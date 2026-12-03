import { supabase } from './supabaseClient.js';
import { requireAuth, logoutUser } from './auth.js';
import {
  escapeHTML,
  formatJenisLaporan,
  formatStatusLaporan,
  renderImageOrPlaceholder,
  showToast,
  setButtonLoading
} from './utils.js';

let currentProfile = null;
let currentLaporan = null;

const detailContainer = document.getElementById('detail-container');
const detailClaimBtn = document.getElementById('detail-claim-btn');
const logoutBtn = document.getElementById('logout-btn');
const sidebarLogoutBtn = document.getElementById('sidebar-logout-btn');

const claimModal = document.getElementById('claim-modal');
const claimModalDesc = document.getElementById('claim-modal-desc');
const modalCancelBtn = document.getElementById('modal-cancel-btn');
const modalConfirmBtn = document.getElementById('modal-confirm-btn');

async function init() {
  const auth = await requireAuth();
  if (!auth) return;
  currentProfile = auth.profile;

  logoutBtn.addEventListener('click', logoutUser);
  if (sidebarLogoutBtn) sidebarLogoutBtn.addEventListener('click', logoutUser);
  modalCancelBtn.addEventListener('click', closeClaimModal);
  claimModal.addEventListener('click', (e) => {
    if (e.target === claimModal) closeClaimModal();
  });
  modalConfirmBtn.addEventListener('click', handleConfirmClaim);
  detailClaimBtn.addEventListener('click', openClaimModal);

  const params = new URLSearchParams(window.location.search);
  const laporanId = params.get('id');

  if (!laporanId) {
    detailContainer.innerHTML = '<div class="state-box">ID laporan tidak ditemukan di URL.</div>';
    return;
  }

  await loadDetail(laporanId);
}

async function loadDetail(laporanId) {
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
    .eq('id', laporanId)
    .single();

  if (error || !data) {
    detailContainer.innerHTML = '<div class="state-box">Data laporan tidak ditemukan.</div>';
    return;
  }

  currentLaporan = data;
  await evaluateClaimButton();
  renderDetail(data);
}

async function evaluateClaimButton() {
  const isAdmin = currentProfile.tipe_user === 'admin';
  const isOwnReport = currentLaporan.id_pelapor === currentProfile.nim;
  const isBelumDiclaim = currentLaporan.status === 'belum_diclaim';

  if (isAdmin || isOwnReport || !isBelumDiclaim) {
    detailClaimBtn.style.display = 'none';
    return;
  }

  const { data: existingClaim } = await supabase
    .from('claim')
    .select('id')
    .eq('id_laporan', currentLaporan.id)
    .eq('id_claim', currentProfile.nim)
    .maybeSingle();

  if (existingClaim) {
    detailClaimBtn.style.display = 'inline-flex';
    detailClaimBtn.textContent = 'Sudah Diajukan';
    detailClaimBtn.disabled = true;
  } else {
    detailClaimBtn.style.display = 'inline-flex';
    detailClaimBtn.textContent = 'Buat Claim';
    detailClaimBtn.disabled = false;
  }
}

function renderDetail(item) {
  const barang = item.barang || {};
  const pelapor = item.pelapor || {};
  const statusClass = item.status === 'diclaim' ? 'badge-diclaim' : 'badge-belum';

  detailContainer.innerHTML = `
    <div class="detail-grid">
      <div class="detail-photo-box">
        ${renderImageOrPlaceholder(barang.foto, barang.nama_barang || 'Foto barang', true)}
      </div>

      <div class="detail-meta-list">
        <div class="detail-row">
          <span class="detail-label">Nama Barang</span>
          <span class="detail-value">${escapeHTML(barang.nama_barang || '-')}</span>
        </div>

        <div class="detail-row">
          <span class="detail-label">Nama Pelapor</span>
          <span class="detail-value">${escapeHTML(pelapor.nama || item.id_pelapor)} (${escapeHTML(item.id_pelapor)})</span>
        </div>

        <div class="detail-row">
          <span class="detail-label">Lokasi</span>
          <span class="detail-value">${escapeHTML(barang.lokasi || '-')}</span>
        </div>

        <div class="detail-row">
          <span class="detail-label">Jenis Barang</span>
          <span class="detail-value">${escapeHTML(barang.jenis || '-')}</span>
        </div>

        <div class="detail-row">
          <span class="detail-label">Jenis Laporan</span>
          <span class="detail-value">
            <span class="badge badge-${escapeHTML(item.jenis_laporan)}">${formatJenisLaporan(item.jenis_laporan)}</span>
            <span class="badge ${statusClass}">${formatStatusLaporan(item.status)}</span>
          </span>
        </div>

        <div class="detail-row">
          <span class="detail-label">Deskripsi</span>
          <span class="detail-value">${escapeHTML(barang.deskripsi || '-')}</span>
        </div>
      </div>
    </div>
  `;
}

function openClaimModal() {
  if (!currentLaporan) return;
  const namaBarang = currentLaporan.barang?.nama_barang || 'barang ini';
  claimModalDesc.textContent = `Anda akan mengajukan claim untuk "${namaBarang}".`;
  claimModal.classList.add('open');
}

function closeClaimModal() {
  claimModal.classList.remove('open');
}

async function handleConfirmClaim() {
  if (!currentLaporan) return;

  const jenisClaim =
    currentLaporan.jenis_laporan === 'menemukan' ? 'kehilangan' : 'menemukan';

  setButtonLoading(modalConfirmBtn, true, 'Mengirim...');
  try {
    const { error } = await supabase.from('claim').insert({
      id_laporan: currentLaporan.id,
      id_claim: currentProfile.nim,
      jenis_claim: jenisClaim,
      status: 'menunggu_acc'
    });

    if (error) throw error;

    showToast('Claim berhasil dikirim dan menunggu persetujuan admin.', 'success');
    closeClaimModal();
    await evaluateClaimButton();
  } catch (err) {
    showToast(err.message || 'Gagal mengajukan claim.', 'error');
  } finally {
    setButtonLoading(modalConfirmBtn, false);
  }
}

init();
