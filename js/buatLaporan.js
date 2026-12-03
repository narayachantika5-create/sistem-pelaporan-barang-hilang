import { supabase } from './supabaseClient.js';
import { STORAGE_BUCKET } from './config.js';
import { requireAuth, logoutUser } from './auth.js';
import { showToast, setButtonLoading } from './utils.js';

const MAX_FILE_SIZE = 2 * 1024 * 1024; // 2 MB
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

let currentProfile = null;

const form = document.getElementById('buat-laporan-form');
const logoutBtn = document.getElementById('logout-btn');
const sidebarLogoutBtn = document.getElementById('sidebar-logout-btn');
const fotoInput = document.getElementById('foto-barang');
const fotoPreview = document.getElementById('foto-preview');
const submitBtn = document.getElementById('submit-laporan-btn');

async function init() {
  const auth = await requireAuth();
  if (!auth) return;
  currentProfile = auth.profile;

  logoutBtn.addEventListener('click', logoutUser);
  if (sidebarLogoutBtn) sidebarLogoutBtn.addEventListener('click', logoutUser);

  fotoInput.addEventListener('change', () => {
    const file = fotoInput.files?.[0];
    if (!file) {
      fotoPreview.style.display = 'none';
      fotoPreview.src = '';
      return;
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      showToast('Format foto harus JPG, PNG, atau WebP.', 'error');
      fotoInput.value = '';
      fotoPreview.style.display = 'none';
      return;
    }

    if (file.size > MAX_FILE_SIZE) {
      showToast('Ukuran foto maksimal 2 MB.', 'error');
      fotoInput.value = '';
      fotoPreview.style.display = 'none';
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      fotoPreview.src = e.target.result;
      fotoPreview.style.display = 'block';
    };
    reader.readAsDataURL(file);
  });

  form.addEventListener('submit', handleSubmit);
}

async function uploadFoto(file) {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const filePath = `${currentProfile.nim}/${Date.now()}_${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(filePath, file, {
      cacheControl: '3600',
      upsert: false
    });

  if (uploadError) {
    throw new Error(`Gagal mengunggah foto: ${uploadError.message}`);
  }

  const { data: urlData } = supabase.storage
    .from(STORAGE_BUCKET)
    .getPublicUrl(filePath);

  return urlData.publicUrl;
}

async function handleSubmit(e) {
  e.preventDefault();

  const namaBarang = document.getElementById('nama-barang').value.trim();
  const jenisBarang = document.getElementById('jenis-barang').value.trim();
  const lokasi = document.getElementById('lokasi').value.trim();
  const jenisLaporan = document.getElementById('jenis-laporan').value;
  const deskripsi = document.getElementById('deskripsi').value.trim();
  const fotoFile = fotoInput.files?.[0] || null;

  if (!namaBarang || !jenisBarang || !lokasi || !jenisLaporan || !deskripsi) {
    showToast('Mohon lengkapi seluruh data laporan.', 'error');
    return;
  }

  setButtonLoading(submitBtn, true, 'Menyimpan laporan...');
  let createdBarangId = null;

  try {
    let fotoUrl = null;
    if (fotoFile) {
      fotoUrl = await uploadFoto(fotoFile);
    }

    const { data: barangData, error: barangError } = await supabase
      .from('barang')
      .insert({
        nama_barang: namaBarang,
        jenis: jenisBarang,
        lokasi,
        deskripsi,
        foto: fotoUrl,
        created_by: currentProfile.nim
      })
      .select('id')
      .single();

    if (barangError) {
      throw new Error(`Gagal menyimpan data barang: ${barangError.message}`);
    }

    createdBarangId = barangData.id;

    const { error: laporanError } = await supabase.from('laporan').insert({
      jenis_laporan: jenisLaporan,
      id_barang: createdBarangId,
      id_pelapor: currentProfile.nim,
      status: 'belum_diclaim'
    });

    if (laporanError) {
      await supabase.from('barang').delete().eq('id', createdBarangId);
      throw new Error(`Gagal menyimpan laporan: ${laporanError.message}`);
    }

    showToast('Laporan berhasil dibuat!', 'success');
    setTimeout(() => {
      window.location.replace('beranda.html');
    }, 600);
  } catch (err) {
    showToast(err.message || 'Terjadi kesalahan saat membuat laporan.', 'error');
    setButtonLoading(submitBtn, false);
  }
}

init();
