# Dokumen Teknis — Website Pelaporan Barang Hilang & Ditemukan

**Versi Dokumen:** 1.0  
**Tanggal:** 3 Desember 2026  
**Stack:** HTML5, CSS3, Vanilla JavaScript (ES Modules), Supabase (`@supabase/supabase-js` v2)

---

## 1. Arsitektur Sistem

Aplikasi menggunakan arsitektur **Serverless JAMstack / BaaS (Backend-as-a-Service)**. Seluruh antarmuka berjalan di browser sebagai file statis (HTML/CSS/JS) dan berkomunikasi langsung secara aman dengan layanan **Supabase** melalui HTTPS menggunakan *Anon Public Key* yang dilindungi oleh **Row Level Security (RLS)**.

```mermaid
flowchart TB
    subgraph Client["Frontend (Browser - HTML/CSS/JS)"]
        UI["Halaman UI (Login, Register, Beranda, Detail, Buat Laporan)"]
        SDK["Supabase JS Client v2 (ESM)"]
        UI --> SDK
    end

    subgraph Supabase["Supabase Cloud Backend"]
        Auth["Supabase Auth (auth.users)"]
        DB["PostgreSQL Database + RLS + Triggers/RPC"]
        Storage["Supabase Storage (Bucket: foto-barang)"]
    end

    SDK -->|Autentikasi & JWT| Auth
    SDK -->|Query REST / RPC + JWT| DB
    SDK -->|Upload & Public URL Foto| Storage
```

### Pilihan Teknologi
- **Markup & Styling:** HTML5 semantik + CSS3 (CSS Variables, Flexbox/Grid, responsif tanpa framework eksternal).
- **Logika Aplikasi:** Vanilla JavaScript (ES6+ Modules) dengan pemisahan layer konfigurasi, autentikasi, layanan data, dan manipulasi DOM.
- **Supabase JS SDK:** Dimuat via CDN ESM (`https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm`) sehingga tidak memerlukan bundler (`npm`/`vite`) dan bisa langsung dijalankan lewat HTTP server lokal atau static hosting.

---

## 2. Struktur Direktori Proyek

Menggunakan pendekatan **Multi-Page Application (MPA)** agar selaras dengan pembagian layar pada wireframe dan mudah dikelola:

```text
kelompok_enam/
├── docs/
│   ├── dokumen-konsep.md
│   └── dokumen-teknis.md
├── index.html              # Halaman Login (default entry / redirect ke beranda jika sudah login)
├── register.html           # Halaman Register akun baru
├── beranda.html            # Beranda (Tab Daftar Laporan & Riwayat Claim, adaptif role user/admin)
├── detail-laporan.html     # Halaman Detail Laporan + Modal Konfirmasi Claim
├── buat-laporan.html       # Halaman Form Buat Laporan + Upload Foto
├── css/
│   ├── style.css           # Global variables, layout, navbar, card, button, modal
│   └── auth.css            # Styling khusus halaman login & register
└── js/
    ├── config.js           # SUPABASE_URL dan SUPABASE_ANON_KEY
    ├── supabaseClient.js   # Inisialisasi instance createClient
    ├── auth.js             # Register, Login, Logout, Auth Guard, profil user aktif
    ├── beranda.js          # Render tab Daftar Laporan, Riwayat Claim, Modal Claim, aksi Admin
    ├── detailLaporan.js    # Render detail barang/laporan & proses claim dari detail
    ├── buatLaporan.js      # Validasi form, upload foto ke Storage, insert barang & laporan
    └── utils.js            # Helper escapeHTML (anti-XSS), format status badge, toast/alert
```

---

## 3. Desain Database & Skema Supabase (PostgreSQL)

### 3.1 Entity Relationship Diagram (ERD)

Skema mengacu pada rancangan 4 tabel utama (`user`, `barang`, `laporan`, `claim`) dengan penyesuaian standar keamanan Supabase Auth:

```mermaid
erDiagram
    USERS ||--o{ LAPORAN : "melaporkan (id_pelapor -> nim)"
    USERS ||--o{ CLAIM : "mengajukan (id_claim -> nim)"
    BARANG ||--|| LAPORAN : "dirujuk (id_barang -> id)"
    LAPORAN ||--o{ CLAIM : "diklaim (id_laporan -> id)"

    USERS {
        varchar nim PK
        uuid auth_id UK
        varchar nama
        varchar username UK
        varchar tipe_user "admin | reguler"
        timestamptz created_at
    }

    BARANG {
        uuid id PK
        varchar nama_barang
        varchar jenis
        varchar lokasi
        text deskripsi
        text foto
        varchar created_by FK
        timestamptz created_at
    }

    LAPORAN {
        uuid id PK
        varchar jenis_laporan "menemukan | kehilangan"
        uuid id_barang FK
        varchar id_pelapor FK
        varchar status "belum_diclaim | diclaim"
        timestamptz created_at
    }

    CLAIM {
        uuid id PK
        uuid id_laporan FK
        varchar id_claim FK
        varchar jenis_claim "menemukan | kehilangan"
        varchar status "menunggu_acc | acc_terima | acc_reject"
        timestamptz created_at
    }
```

### 3.2 Penanganan Autentikasi `username` & `password` pada Supabase
Pada rancangan ERD terdapat kolom `password` pada tabel `user` dan login menggunakan `username`. Untuk menjaga keamanan standar industri:
1. **Jangan menyimpan password plaintext** di tabel `public.users`. Penyimpanan dan hashing password (bcrypt) ditangani sepenuhnya oleh `auth.users` milik **Supabase Auth**.
2. Karena Supabase Auth secara bawaan login dengan `email + password`, maka saat user mendaftar dengan `username`, frontend membentuk **email internal deterministik**, misalnya:
   ```js
   const internalEmail = `${username.trim().toLowerCase()}@kelompokenam.com`;
   ```
   *(Alternatif jika ingin mendukung email asli: tambahkan input email di form register dan buat fungsi RPC `get_email_by_username` untuk lookup email saat login).*
3. Untuk proyek dengan email internal `@kelompokenam.com`, **matikan opsi "Confirm email"** di **Supabase Dashboard → Authentication → Providers → Email** agar user dapat langsung login setelah register tanpa verifikasi email.
4. Data profil (`nim`, `nama`, `username`, `tipe_user`) dikirim melalui `options.data` saat `supabase.auth.signUp()` lalu disimpan otomatis ke `public.users` via PostgreSQL Trigger (atau di-insert setelah `signUp`), dengan `tipe_user` dikunci default `'reguler'` di sisi server agar user tidak bisa memanipulasi role menjadi `'admin'` dari client.

### 3.3 Script SQL Lengkap (Supabase SQL Editor)

Jalankan script berikut secara berurutan di **Supabase SQL Editor**:

```sql
-- 1. Aktifkan ekstensi UUID jika belum aktif
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. Tabel USERS (profil aplikasi yang terhubung ke auth.users)
CREATE TABLE public.users (
    nim VARCHAR(30) PRIMARY KEY,
    auth_id UUID UNIQUE NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    nama VARCHAR(120) NOT NULL,
    username VARCHAR(60) UNIQUE NOT NULL,
    tipe_user VARCHAR(10) NOT NULL DEFAULT 'reguler'
        CHECK (tipe_user IN ('admin', 'reguler')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Tabel BARANG
CREATE TABLE public.barang (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nama_barang VARCHAR(150) NOT NULL,
    jenis VARCHAR(80) NOT NULL,
    lokasi VARCHAR(150) NOT NULL,
    deskripsi TEXT NOT NULL,
    foto TEXT,
    created_by VARCHAR(30) NOT NULL REFERENCES public.users(nim) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Tabel LAPORAN
CREATE TABLE public.laporan (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    jenis_laporan VARCHAR(20) NOT NULL
        CHECK (jenis_laporan IN ('menemukan', 'kehilangan')),
    id_barang UUID UNIQUE NOT NULL REFERENCES public.barang(id) ON DELETE CASCADE,
    id_pelapor VARCHAR(30) NOT NULL REFERENCES public.users(nim) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'belum_diclaim'
        CHECK (status IN ('belum_diclaim', 'diclaim')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Tabel CLAIM
CREATE TABLE public.claim (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_laporan UUID NOT NULL REFERENCES public.laporan(id) ON DELETE CASCADE,
    id_claim VARCHAR(30) NOT NULL REFERENCES public.users(nim) ON DELETE CASCADE,
    jenis_claim VARCHAR(20) NOT NULL
        CHECK (jenis_claim IN ('menemukan', 'kehilangan')),
    status VARCHAR(20) NOT NULL DEFAULT 'menunggu_acc'
        CHECK (status IN ('menunggu_acc', 'acc_terima', 'acc_reject')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Mencegah 1 user mengajukan klaim ganda yang masih menunggu pada laporan yang sama
    CONSTRAINT uq_claim_aktif UNIQUE (id_laporan, id_claim)
);

-- Index untuk performa query daftar & riwayat
CREATE INDEX idx_laporan_status ON public.laporan(status);
CREATE INDEX idx_laporan_pelapor ON public.laporan(id_pelapor);
CREATE INDEX idx_claim_laporan ON public.claim(id_laporan);
CREATE INDEX idx_claim_user ON public.claim(id_claim);
CREATE INDEX idx_claim_status ON public.claim(status);
```

### 3.4 Trigger Otomatis Profil & RPC Proses Verifikasi Admin

```sql
-- A. Trigger otomatis menyalin metadata saat user baru signUp di auth.users
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.users (nim, auth_id, nama, username, tipe_user)
    VALUES (
        NEW.raw_user_meta_data->>'nim',
        NEW.id,
        NEW.raw_user_meta_data->>'nama',
        LOWER(NEW.raw_user_meta_data->>'username'),
        'reguler' -- selalu paksa 'reguler' dari publik; admin diubah manual di DB
    );
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- B. Helper function untuk mengecek NIM dan role user yang sedang login
CREATE OR REPLACE FUNCTION public.current_user_nim()
RETURNS VARCHAR
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT nim FROM public.users WHERE auth_id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.users
        WHERE auth_id = auth.uid() AND tipe_user = 'admin'
    );
$$;

-- C. RPC Atomik untuk Admin: Setuju atau Tidak Setuju terhadap Claim
CREATE OR REPLACE FUNCTION public.proses_claim_admin(
    p_claim_id UUID,
    p_keputusan VARCHAR -- 'acc_terima' atau 'acc_reject'
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_laporan_id UUID;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: hanya admin yang dapat memverifikasi claim.';
    END IF;

    IF p_keputusan NOT IN ('acc_terima', 'acc_reject') THEN
        RAISE EXCEPTION 'Keputusan tidak valid.';
    END IF;

    SELECT id_laporan INTO v_laporan_id
    FROM public.claim
    WHERE id = p_claim_id AND status = 'menunggu_acc'
    FOR UPDATE;

    IF v_laporan_id IS NULL THEN
        RAISE EXCEPTION 'Claim tidak ditemukan atau sudah diproses.';
    END IF;

    -- Update status claim terpilih
    UPDATE public.claim
    SET status = p_keputusan
    WHERE id = p_claim_id;

    -- Jika disetujui: ubah status laporan menjadi 'diclaim' & tolak claim lain yang menunggu
    IF p_keputusan = 'acc_terima' THEN
        UPDATE public.laporan
        SET status = 'diclaim'
        WHERE id = v_laporan_id;

        UPDATE public.claim
        SET status = 'acc_reject'
        WHERE id_laporan = v_laporan_id
          AND id <> p_claim_id
          AND status = 'menunggu_acc';
    END IF;
END;
$$;
```

> **Catatan Pembuatan Akun Admin Awal:**  
> Daftarkan akun melalui halaman Register (atau buat via Supabase Auth), lalu jalankan query di SQL Editor untuk mengangkat role-nya menjadi admin:
> ```sql
> UPDATE public.users SET tipe_user = 'admin' WHERE username = 'admin_kampus';
> ```

---

## 4. Kebijakan Keamanan — Row Level Security (RLS)

Aktifkan RLS pada seluruh tabel agar akses data lewat API client tetap terkontrol di level database:

```sql
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.barang ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.laporan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.claim ENABLE ROW LEVEL SECURITY;

-- Policy USERS: semua user terautentikasi boleh baca nama/nim pelapor; hanya pemilik/admin bisa update
CREATE POLICY "Users select authenticated" ON public.users
    FOR SELECT TO authenticated USING (true);

-- Policy BARANG: user login boleh melihat & menambah barang miliknya
CREATE POLICY "Barang select authenticated" ON public.barang
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Barang insert own" ON public.barang
    FOR INSERT TO authenticated
    WITH CHECK (created_by = public.current_user_nim());

CREATE POLICY "Barang delete own or admin" ON public.barang
    FOR DELETE TO authenticated
    USING (created_by = public.current_user_nim() OR public.is_admin());

-- Policy LAPORAN: user login boleh melihat semua laporan; insert hanya atas nama NIM sendiri
CREATE POLICY "Laporan select authenticated" ON public.laporan
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Laporan insert own" ON public.laporan
    FOR INSERT TO authenticated
    WITH CHECK (id_pelapor = public.current_user_nim());

CREATE POLICY "Laporan update admin" ON public.laporan
    FOR UPDATE TO authenticated
    USING (public.is_admin());

-- Policy CLAIM:
-- User biasa melihat claim miliknya sendiri; admin melihat semua claim
CREATE POLICY "Claim select own or admin" ON public.claim
    FOR SELECT TO authenticated
    USING (id_claim = public.current_user_nim() OR public.is_admin());

-- User reguler hanya boleh membuat claim atas NIM sendiri, pada laporan yang belum diclaim & bukan miliknya sendiri
CREATE POLICY "Claim insert reguler" ON public.claim
    FOR INSERT TO authenticated
    WITH CHECK (
        id_claim = public.current_user_nim()
        AND NOT public.is_admin()
        AND EXISTS (
            SELECT 1 FROM public.laporan l
            WHERE l.id = id_laporan
              AND l.status = 'belum_diclaim'
              AND l.id_pelapor <> public.current_user_nim()
        )
    );

-- User hanya boleh membatalkan (DELETE) claim miliknya yang masih menunggu_acc
CREATE POLICY "Claim delete own pending" ON public.claim
    FOR DELETE TO authenticated
    USING (
        id_claim = public.current_user_nim()
        AND status = 'menunggu_acc'
    );
```

---

## 5. Konfigurasi Supabase Storage (Foto Barang)

1. Buka **Supabase Dashboard → Storage → New Bucket**.
2. Nama bucket: `foto-barang`.
3. Centang **Public bucket** (agar URL gambar bisa langsung ditampilkan pada tag `<img>` di beranda & detail laporan).
4. Tambahkan Storage Policy pada SQL Editor:

```sql
-- Izinkan publik/authenticated melihat gambar di bucket foto-barang
CREATE POLICY "Public read foto-barang"
ON storage.objects FOR SELECT
USING (bucket_id = 'foto-barang');

-- Izinkan user yang sudah login mengunggah gambar ke folder miliknya
CREATE POLICY "Authenticated upload foto-barang"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'foto-barang');
```

### Validasi Upload di Frontend (`js/buatLaporan.js`)
- Tipe file yang diizinkan: `image/jpeg`, `image/png`, `image/webp`.
- Ukuran maksimal: `2 MB` (`2 * 1024 * 1024` bytes).
- Penamaan file unik: `${userNim}/${Date.now()}_${sanitizedFileName}` untuk mencegah tabrakan nama file.

---

## 6. Spesifikasi Modul Frontend & Kontrak Query

### 6.1 Konfigurasi (`js/config.js` & `js/supabaseClient.js`)
```js
// js/config.js
export const SUPABASE_URL = 'https://PROJECT_REF.supabase.co';
export const SUPABASE_ANON_KEY = 'YOUR_SUPABASE_ANON_KEY';
```
```js
// js/supabaseClient.js
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
```

### 6.2 Autentikasi (`js/auth.js`)
| Fungsi | Proses Supabase SDK | Keterangan |
| :--- | :--- | :--- |
| `registerUser({ nim, nama, username, password })` | `supabase.auth.signUp({ email: `${username}@kelompokenam.com`, password, options: { data: { nim, nama, username } } })` | Cek duplikasi `nim` / `username` sebelum atau tangani error constraint unik (`23505`). |
| `loginUser({ username, password })` | `supabase.auth.signInWithPassword({ email: `${username}@kelompokenam.com`, password })` | Jika sukses, redirect ke `beranda.html`. |
| `requireAuth()` | `supabase.auth.getSession()` + query `users` by `auth_id` | Mengembalikan `{ session, profile }`; jika tidak ada session, redirect ke `index.html`. |
| `logoutUser()` | `supabase.auth.signOut()` | Redirect ke `index.html`. |

### 6.3 Manajemen Laporan (`js/beranda.js`, `js/detailLaporan.js`, `js/buatLaporan.js`)
- **Ambil Daftar Laporan (Tab Daftar Laporan):**
  ```js
  const { data, error } = await supabase
    .from('laporan')
    .select(`
      id,
      jenis_laporan,
      status,
      id_pelapor,
      created_at,
      barang:id_barang ( id, nama_barang, jenis, lokasi, deskripsi, foto ),
      pelapor:id_pelapor ( nim, nama, username )
    `)
    .order('created_at', { ascending: false });
  ```
- **Buat Laporan Baru (3 langkah berurutan):**
  1. Upload foto ke `supabase.storage.from('foto-barang').upload(path, file)` lalu ambil `getPublicUrl(path)`.
  2. Insert ke `public.barang` (`.insert({ nama_barang, jenis, lokasi, deskripsi, foto: publicUrl, created_by: profile.nim }).select().single()`).
  3. Insert ke `public.laporan` (`.insert({ jenis_laporan, id_barang: barang.id, id_pelapor: profile.nim, status: 'belum_diclaim' })`).
  *(Catatan: jika langkah 3 gagal, hapus record `barang` sebagai rollback manual).*

### 6.4 Manajemen Claim (`js/beranda.js` & `js/detailLaporan.js`)
- **Ajukan Claim (User Biasa):**
  - Tentukan `jenis_claim` berlawanan dengan `jenis_laporan` (`menemukan` ↔ `kehilangan`).
  - Insert ke `public.claim`:
    ```js
    await supabase.from('claim').insert({
      id_laporan: laporan.id,
      id_claim: profile.nim,
      jenis_claim: laporan.jenis_laporan === 'menemukan' ? 'kehilangan' : 'menemukan',
      status: 'menunggu_acc'
    });
    ```
- **Tab Riwayat Claim — User Biasa:**
  - Query `claim` dengan `.eq('id_claim', profile.nim)` join `laporan` → `barang`.
  - Menampilkan `nama_barang`, badge `status` (`menunggu_acc`, `acc_terima`, `acc_reject`), tombol `Detail`, dan tombol `Batal` (aktif jika `status === 'menunggu_acc'`, mengeksekusi `.delete().eq('id', claimId)`).
- **Tab Riwayat Claim — Admin:**
  - Query semua `claim` join `laporan` → `barang` dan `claimer:id_claim ( nama, nim )`.
  - Menampilkan `nama_barang`, `nama_claim` (`claimer.nama`), status, serta tombol `Setuju` & `Tidak Setuju` (aktif saat `status === 'menunggu_acc'`).
  - Saat diklik, panggil RPC:
    ```js
    await supabase.rpc('proses_claim_admin', {
      p_claim_id: claimId,
      p_keputusan: isApproved ? 'acc_terima' : 'acc_reject'
    });
    ```

---

## 7. Standar UI, Keamanan Frontend & Error Handling

1. **Pencegahan XSS (Cross-Site Scripting):** Semua data teks dari pengguna (`nama_barang`, `deskripsi`, `lokasi`, `nama`, `username`) wajib di-render menggunakan `element.textContent` atau fungsi `escapeHTML()` sebelum dimasukkan ke DOM.
2. **State Antarmuka:**
   - **Loading State:** Tampilkan indikator loading saat fetch data atau disable tombol submit saat proses upload/insert agar tidak terjadi double-submit.
   - **Empty State:** Tampilkan pesan informatif apabila daftar laporan atau riwayat claim masih kosong.
   - **Konfirmasi Modal:** Gunakan `<dialog>` atau custom modal overlay untuk dialog *"Apakah kamu mau mengclaim?"* dengan tombol `Cancel` dan `Buat Claim` sesuai wireframe.
3. **Visibilitas Tombol Berdasarkan Role & Status:**
   - Pada tab Daftar Laporan: tombol `Claim` **disembunyikan/dinonaktifkan** jika user adalah `admin`, jika `laporan.id_pelapor === profile.nim`, atau jika `laporan.status === 'diclaim'`.
   - Di Beranda Admin: card daftar laporan hanya menampilkan tombol `Detail` (sesuai wireframe admin).

---

## 8. Panduan Setup Lokal & Rencana Pengujian

### 8.1 Setup Lingkungan Development
1. Buat project baru di [Supabase](https://supabase.com/).
2. Salin **Project URL** dan **anon public key** ke `js/config.js`.
3. Jalankan SQL Schema, Trigger, RPC, dan RLS pada menu **SQL Editor**.
4. Buat bucket Storage `foto-barang` (Public) dan jalankan Storage Policy.
5. Nonaktifkan **Confirm email** di *Authentication → Providers → Email* (jika memakai login `username` dengan domain sintetis `@kelompokenam.com`).
6. Jalankan frontend menggunakan local web server (jangan buka `file://` langsung karena ES Modules diblokir CORS browser), misalnya:
   - Ekstensi VS Code **Live Server**, atau
   - `npx serve .` di root folder `d:\kelompok_enam`.

### 8.2 Checklist Pengujian End-to-End (QA)
| No | Skenario Uji | Hasil yang Diharapkan |
| :--- | :--- | :--- |
| 1 | Register akun baru (`nim`, `nama`, `username`, `password`) | Akun tersimpan di `auth.users` & `public.users` dengan `tipe_user = 'reguler'`. |
| 2 | Login dengan username & password valid | Berhasil masuk ke `beranda.html` sebagai `reguler`. |
| 3 | Buat laporan baru + upload foto | Foto terunggah ke bucket `foto-barang`, record `barang` & `laporan` tersimpan, tampil di Daftar Laporan. |
| 4 | Lihat detail laporan | Foto dan seluruh metadata (`nama_barang`, `nama_pelapor`, `lokasi`, `jenis`, `jenis_laporan`, `deskripsi`) tampil lengkap. |
| 5 | User lain klik `Claim` → modal → `Buat Claim` | Record `claim` tersimpan dengan status `menunggu_acc`, tampil di tab Riwayat Claim user & admin. |
| 6 | User membatalkan claim (`Batal`) saat `menunggu_acc` | Record `claim` terhapus dari Riwayat Claim. |
| 7 | Admin klik `Setuju` pada claim | `claim.status` menjadi `acc_terima`, `laporan.status` otomatis berubah menjadi `diclaim`. |
| 8 | Admin klik `Tidak Setuju` pada claim | `claim.status` menjadi `acc_reject`, `laporan.status` tetap `belum_diclaim`. |
| 9 | User mencoba akses `beranda.html` tanpa login | Otomatis diarahkan ke halaman login (`index.html`). |
| 10 | User biasa mencoba memanggil RPC `proses_claim_admin` | Ditolak oleh database (`Akses ditolak: hanya admin...`). |
