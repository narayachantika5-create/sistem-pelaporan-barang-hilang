# Dokumen Konsep — Website Pelaporan Barang Hilang & Ditemukan (Lost & Found)

**Versi Dokumen:** 1.0  
**Tanggal:** 3 Desember 2026  
**Stack Target:** HTML5, CSS3, Vanilla JavaScript (ES Modules), Supabase (Auth, PostgreSQL Database, Storage)

---

## 1. Latar Belakang & Ringkasan Eksekutif

Di lingkungan kampus maupun institusi pendidikan, kasus kehilangan atau penemuan barang milik civitas akademika sering terjadi. Proses pelaporan secara manual (pengumuman lisan, papan pengumuman, atau grup chat yang tidak terstruktur) menyebabkan informasi cepat tenggelam, sulit dicari kembali, dan tidak memiliki catatan riwayat klaim yang jelas.

Website **Pelaporan Barang Hilang & Ditemukan** ini dirancang sebagai platform terpusat berbasis web yang memungkinkan pengguna (mahasiswa/civitas dengan identitas NIM) untuk:
1. Melaporkan barang yang hilang atau barang yang ditemukan lengkap dengan foto dan lokasi.
2. Melihat daftar laporan barang yang aktif beserta detailnya.
3. Mengajukan klaim atas barang yang dilaporkan dan memantau status persetujuan klaim.
4. Memungkinkan admin memverifikasi dan menyetujui atau menolak klaim yang masuk agar penyerahan barang tercatat secara tertib.

---

## 2. Tujuan & Ruang Lingkup

### 2.1 Tujuan Sistem
- Menyediakan media pelaporan barang hilang dan ditemukan yang terstruktur, mudah diakses melalui browser desktop maupun mobile.
- Menghindari klaim sepihak dengan mekanisme verifikasi admin (`menunggu_acc`, `acc_terima`, `acc_reject`).
- Menyimpan rekam jejak data akun, barang, laporan, dan klaim secara persisten di cloud menggunakan **Supabase**.

### 2.2 Ruang Lingkup MVP (Berdasarkan Rancangan)
Sistem mencakup fitur inti berikut:
- **Autentikasi Pengguna:** Registrasi akun baru (`nim`, `nama lengkap`, `username`, `password`), Login, dan Logout.
- **Manajemen Laporan Barang:** Melihat daftar laporan, melihat detail laporan, serta membuat laporan baru (`menemukan` atau `kehilangan`) dengan unggah foto barang.
- **Manajemen Klaim (User Biasa):** Mengajukan klaim melalui konfirmasi modal (dari beranda maupun halaman detail), memantau status klaim di tab *Riwayat Claim*, serta membatalkan klaim yang masih menunggu persetujuan.
- **Verifikasi Klaim (Admin):** Melihat daftar laporan, memantau klaim yang masuk di tab *Riwayat Claim* admin, serta menyetujui (`setuju`) atau menolak (`tidak setuju`) klaim.

---

## 3. Aktor & Hak Akses Pengguna

Berdasarkan rancangan tabel `user` (`tipe_user`: `admin`, `reguler`) dan diagram alur pengguna, terdapat dua peran utama:

| Peran (`tipe_user`) | Deskripsi | Hak Akses Utama |
| :--- | :--- | :--- |
| **User Biasa (`reguler`)** | Pengguna umum / mahasiswa yang memiliki NIM | - Registrasi & Login<br>- Melihat daftar laporan & detail laporan<br>- Membuat laporan (`menemukan` / `kehilangan`)<br>- Mengajukan klaim barang & membatalkan klaim sendiri<br>- Melihat riwayat klaim pribadi & status ACC<br>- Logout |
| **Admin (`admin`)** | Pengelola / petugas verifikasi laporan dan klaim | - Login & Logout<br>- Melihat daftar laporan & detail laporan<br>- Membuat laporan (tersedia tombol *Buat Laporan* di header)<br>- Melihat daftar klaim yang masuk di tab *Riwayat Claim*<br>- Menyetujui (`setuju` → `acc_terima`) atau menolak (`tidak setuju` → `acc_reject`) klaim |

---

## 4. Konsep Data Utama

Sesuai diagram konseptual *"data yang disimpan"*, sistem mengelola 4 entitas data utama:

1. **Akun (`user`)**  
   Menyimpan identitas pengguna berupa `nim`, `nama`, `username`, kredensial autentikasi, dan peran (`tipe_user`: `admin` atau `reguler`).
2. **Barang (`barang`)**  
   Menyimpan informasi fisik barang yang dilaporkan: `id`, `nama_barang`, `jenis`, `lokasi`, `deskripsi`, dan `foto`.
3. **Laporan (`laporan`)**  
   Menghubungkan pelapor (`id_pelapor` → `user.nim`) dengan barang (`id_barang` → `barang.id`), dilengkapi `jenis_laporan` (`menemukan` / `kehilangan`) serta `status` (`belum_diclaim` / `diclaim`).
4. **Claim (`claim`)**  
   Menyimpan pengajuan klaim terhadap sebuah `laporan` (`id_laporan` → `laporan.id`) oleh pengklaim (`id_claim` → `user.nim`), meliputi `jenis_claim` (`menemukan` / `kehilangan`) dan `status` (`menunggu_acc`, `acc_terima`, `acc_reject`).

---

## 5. Alur Pengguna (User Flow)

Alur sistem mengikuti diagram rancangan dari proses masuk hingga keluar aplikasi:

```mermaid
flowchart LR
    A[Membuat Akun / Register] --> B[Login]
    B --> C[Masuk ke Beranda]
    C --> D[Melihat Daftar Barang]

    D -->|User Biasa| E1[Membuat Laporan]
    E1 --> F1[Data Laporan Tersimpan]
    F1 --> G[Tombol Logout]

    D -->|User Biasa| E2[Mengklaim Barang]
    E2 --> F2[Data Claim Tersimpan]
    F2 --> G

    D -->|Admin| E3[Memverifikasi Claim Laporan]
    E3 --> F3[Data Riwayat & Status Diperbarui]
    F3 --> G
```

### Penjelasan Alur Per Skenario
1. **Onboarding & Autentikasi:** Pengguna baru mendaftar di halaman Register, lalu masuk melalui halaman Login menuju Beranda.
2. **Eksplorasi Daftar Barang:** Di Beranda, pengguna langsung melihat daftar laporan barang dan dapat menekan **Detail** untuk membaca informasi lengkap (foto ukuran penuh, pelapor, lokasi, jenis barang, jenis laporan, dan deskripsi).
3. **Membuat Laporan:** Pengguna menekan tombol **Buat Laporan**, mengisi detail barang + foto + jenis laporan (`menemukan` atau `kehilangan`), lalu menyimpan laporan sehingga muncul di Daftar Laporan.
4. **Mengajukan & Membatalkan Klaim (User Biasa):**
   - Pengguna menekan tombol **Claim** pada kartu di Beranda atau tombol **Buat Claim** di halaman Detail Laporan.
   - Muncul dialog konfirmasi: *"Apakah kamu mau mengclaim?"* dengan pilihan **Cancel** atau **Buat Claim**.
   - Jika dikonfirmasi, klaim tercatat dengan status `menunggu_acc` dan dapat dipantau pada tab **Riwayat Claim** (dengan tombol **Detail** dan **Batal**).
5. **Verifikasi Klaim (Admin):**
   - Admin membuka tab **Riwayat Claim** (yang menampilkan klaim masuk beserta `nama_barang` dan `nama_claim`).
   - Admin menekan **Setuju** (`acc_terima`) atau **Tidak Setuju** (`acc_reject`). Jika disetujui, status laporan berubah menjadi `diclaim`.

---

## 6. Rancangan Antarmuka (Pemetaan Wireframe)

Berdasarkan gambar rancangan wireframe, aplikasi terdiri atas tampilan berikut:

| No | Nama Layar / State | Peran | Elemen & Komponen Utama |
| :--- | :--- | :--- | :--- |
| 1 | **Halaman Register** | Publik | Card form terpusat: input `nim`, `nama lengkap`, `username`, `password`, tombol `Register`, serta tautan ke Login. |
| 2 | **Halaman Login** | Publik | Card form terpusat: input `username`, `password`, tombol submit `Login`, serta tautan ke Register. |
| 3 | **Beranda — Tab Daftar Laporan** | User Biasa | Navbar dengan tab `Daftar Laporan`, `Riwayat Claim`, tombol `Buat Laporan`, dan tombol `Logout`. Daftar card berisi thumbnail foto, `nama_barang`, `nama_pelapor`, tombol `Detail`, dan tombol `Claim`. |
| 4 | **Beranda — Tab Riwayat Claim** | User Biasa | Navbar sama. Daftar card klaim milik user berisi thumbnail foto, `nama_barang`, `status acc`, tombol `Detail`, dan tombol `Batal`. |
| 5 | **Halaman Detail Laporan** | Semua (Login) | Header `Detail Laporan` + tombol `Buat Claim` (khusus user biasa saat status masih `belum_diclaim`). Konten 2 kolom: foto besar di kiri; `nama barang`, `nama pelapor`, `lokasi`, `jenis barang`, `jenis laporan`, dan `deskripsi` di kanan. |
| 6 | **Halaman Buat Laporan** | Semua (Login) | Form terstruktur: `nama barang`, `jenis barang`, `lokasi`, `jenis laporan` (dropdown: `menemukan` / `kehilangan`), `foto barang` (`upload foto`), `deskripsi`, dan tombol `Buat Laporan`. |
| 7 | **Modal Konfirmasi Claim (Beranda)** | User Biasa | Overlay modal di atas daftar beranda berisi pertanyaan *"Apakah kamu mau mengclaim"* dengan tombol `Cancel` dan `Buat Claim`. |
| 8 | **Modal Konfirmasi Claim (Detail)** | User Biasa | Overlay modal di atas halaman detail berisi pertanyaan *"Apakah kamu mau mengclaim"* dengan tombol `Cancel` dan `Buat Claim`. |
| 9 | **Beranda Admin — Tab Daftar Laporan** | Admin | Navbar dengan tab `Daftar Laporan`, `Riwayat Claim`, tombol `Buat Laporan`, `Logout`. Card berisi thumbnail, `nama_barang`, `nama_pelapor`, dan tombol `Detail` (tanpa tombol `Claim`). |
| 10 | **Beranda Admin — Tab Riwayat Claim** | Admin | Daftar klaim masuk berisi thumbnail, `nama_barang`, `nama_claim` (nama pengklaim), tombol `Setuju`, dan tombol `Tidak Setuju`. |

---

## 7. Aturan Bisnis & Catatan Penyempurnaan Rancangan

### 7.1 Aturan Bisnis Inti
1. **Kepemilikan Laporan & Klaim:** Pengguna tidak seharusnya mengklaim laporan yang dibuatnya sendiri (validasi di frontend & backend/RLS).
2. **Status Tunggal Laporan:** Laporan yang sudah berstatus `diclaim` (klaim sudah `acc_terima`) tidak dapat diklaim lagi oleh pengguna lain.
3. **Jenis Klaim Otomatis / Konsisten:**
   - Jika laporan bertipe `menemukan`, maka pengklaim mengaku sebagai pemilik yang `kehilangan` barang tersebut.
   - Jika laporan bertipe `kehilangan`, maka pengklaim melaporkan bahwa ia `menemukan` barang tersebut.
4. **Pembatalan Klaim:** Tombol `Batal` pada tab *Riwayat Claim* user hanya aktif ketika status klaim masih `menunggu_acc`.

### 7.2 Catatan Penyempurnaan dari Gambar Rancangan
Saat meninjau ulang kedua gambar rancangan, ditemukan beberapa detail kecil yang perlu diselaraskan sebelum tahap implementasi kode:
1. **Label Tombol di Halaman Login:** Pada wireframe halaman login, tombol submit masih tertulis `"register"`. Pada implementasi wajib diperbaiki menjadi `"Login"`.
2. **Input `lokasi` pada Form Buat Laporan:** Atribut `lokasi` terdapat di skema tabel `barang` dan tampil di layar `Detail Laporan`, namun belum tergambar pada wireframe `Buat Laporan`. Field `lokasi` perlu ditambahkan di form `Buat Laporan`.
3. **Tombol `Logout` di Header:** Flowchart mencantumkan `tombol logout` sebagai akhir dari setiap alur, namun belum tergambar di header wireframe. Perlu ditambahkan tombol `Logout` (dan info nama/peran user) di pojok kanan navbar beranda.
4. **Kamus Istilah Admin di Flowchart:** Pada flowchart tertulis `[admin] -> Mengclaim laporan -> data riwayat`, sedangkan di wireframe admin tertulis tombol `Setuju` / `Tidak Setuju`. Secara konsep, langkah tersebut berarti **memproses/memverifikasi klaim laporan**.
