import { supabase } from './supabaseClient.js';
import { requireAuth, logoutUser } from './auth.js';
import {
  escapeHTML,
  formatJenisLaporan,
  formatStatusLaporan,
  formatStatusClaim,
  renderImageOrPlaceholder,
  showToast,
  setButtonLoading
} from './utils.js';

let currentProfile = null;
let activeTab = 'daftar';
let activeFilter = 'all';
let searchQuery = '';
let cachedLaporan = [];
let userClaimedIds = new Set();
let pendingClaimTarget = null;

const navUserAvatar = document.getElementById('nav-user-avatar');
const navUserName = document.getElementById('nav-user-name');
const navUserRole = document.getElementById('nav-user-role');
const pageHeading = document.getElementById('page-heading');
const statsGrid = document.getElementById('stats-grid');
const statTotal = document.getElementById('stat-total');
const statMenemukan = document.getElementById('stat-menemukan');
const statKehilangan = document.getElementById('stat-kehilangan');
const statBelum = document.getElementById('stat-belum');
const logoutBtn = document.getElementById('logout-btn');
const sidebarLogoutBtn = document.getElementById('sidebar-logout-btn');
const tabButtons = document.querySelectorAll('.tab-btn');
const daftarToolbar = document.getElementById('daftar-toolbar');
const filterChips = document.querySelectorAll('.filter-chip');
const searchInput = document.getElementById('search-input');
const contentArea = document.getElementById('content-area');

const claimModal = document.getElementById('claim-modal');
const claimModalDesc = document.getElementById('claim-modal-desc');
const modalCancelBtn = document.getElementById('modal-cancel-btn');
const modalConfirmBtn = document.getElementById('modal-confirm-btn');

async function init() {
  const auth = await requireAuth();
  if (!auth) return;

  currentProfile = auth.profile;
  navUserName.textContent = currentProfile.nama;
  navUserRole.textContent = currentProfile.tipe_user;
  if (navUserAvatar) {
    navUserAvatar.textContent = (currentProfile.nama || 'U').trim().charAt(0).toUpperCase();
  }

  const params = new URLSearchParams(window.location.search);
  if (params.get('tab') === 'riwayat') {
    activeTab = 'riwayat';
    syncTabUI();
  }

  bindEvents();
  await loadActiveTab();
}

function bindEvents() {
  logoutBtn.addEventListener('click', logoutUser);
  if (sidebarLogoutBtn) sidebarLogoutBtn.addEventListener('click', logoutUser);

  tabButtons.forEach((btn) => {
    btn.addEventListener('click', async () => {
      activeTab = btn.dataset.tab;
      syncTabUI();
      await loadActiveTab();
    });
  });

  filterChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      activeFilter = chip.dataset.filter;
      filterChips.forEach((c) => c.classList.toggle('active', c === chip));
      renderDaftarLaporan();
    });
  });

  searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value.trim().toLowerCase();
    renderDaftarLaporan();
  });

  modalCancelBtn.addEventListener('click', closeClaimModal);
  claimModal.addEventListener('click', (e) => {
    if (e.target === claimModal) closeClaimModal();
  });
  modalConfirmBtn.addEventListener('click', handleConfirmClaim);
}

function syncTabUI() {
  tabButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === activeTab);
  });
  daftarToolbar.style.display = activeTab === 'daftar' ? 'flex' : 'none';
  if (statsGrid) statsGrid.style.display = activeTab === 'daftar' ? 'grid' : 'none';
  if (pageHeading) {
    pageHeading.textContent = activeTab === 'daftar' ? 'Overview' : 'Riwayat Claim';
  }
}

async function loadActiveTab() {
  contentArea.innerHTML = '<div class="state-box">Memuat data...</div>';
  if (activeTab === 'daftar') {
    await fetchDaftarLaporan();
  } else {
    await fetchRiwayatClaim();
  }
}

async function fetchDaftarLaporan() {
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

  if (error) {
    contentArea.innerHTML = `<div class="state-box">Gagal memuat daftar laporan: ${escapeHTML(error.message)}</div>`;
    return;
  }

  cachedLaporan = data || [];
  updateStats(cachedLaporan);

  if (currentProfile.tipe_user === 'reguler') {
    const { data: myClaims } = await supabase
      .from('claim')
      .select('id_laporan')
      .eq('id_claim', currentProfile.nim);

    userClaimedIds = new Set((myClaims || []).map((c) => c.id_laporan));
  }

  renderDaftarLaporan();
}

function updateStats(list) {
  if (!statTotal) return;
  statTotal.textContent = String(list.length);
  statMenemukan.textContent = String(list.filter((i) => i.jenis_laporan === 'menemukan').length);
  statKehilangan.textContent = String(list.filter((i) => i.jenis_laporan === 'kehilangan').length);
  statBelum.textContent = String(list.filter((i) => i.status === 'belum_diclaim').length);
}

function renderDaftarLaporan() {
  const filtered = cachedLaporan.filter((item) => {
    if (activeFilter === 'menemukan' && item.jenis_laporan !== 'menemukan') return false;
    if (activeFilter === 'kehilangan' && item.jenis_laporan !== 'kehilangan') return false;
    if (activeFilter === 'belum_diclaim' && item.status !== 'belum_diclaim') return false;

    if (searchQuery) {
      const namaBarang = (item.barang?.nama_barang || '').toLowerCase();
      const lokasi = (item.barang?.lokasi || '').toLowerCase();
      const pelapor = (item.pelapor?.nama || '').toLowerCase();
      if (
        !namaBarang.includes(searchQuery) &&
        !lokasi.includes(searchQuery) &&
        !pelapor.includes(searchQuery)
      ) {
        return false;
      }
    }
    return true;
  });

  if (filtered.length === 0) {
    contentArea.innerHTML = '<div class="state-box">Belum ada laporan barang yang sesuai.</div>';
    return;
  }

  const isAdmin = currentProfile.tipe_user === 'admin';

  contentArea.innerHTML = filtered
    .map((item) => {
      const namaBarang = item.barang?.nama_barang || 'Tanpa Nama';
      const namaPelapor = item.pelapor?.nama || item.id_pelapor;
      const isOwnReport = item.id_pelapor === currentProfile.nim;
      const alreadyClaimedByMe = userClaimedIds.has(item.id);
      const canClaim =
        !isAdmin &&
        item.status === 'belum_diclaim' &&
        !isOwnReport &&
        !alreadyClaimedByMe;

      const statusBadgeClass = item.status === 'diclaim' ? 'badge-diclaim' : 'badge-belum';

      let claimBtnHtml = '';
      if (!isAdmin) {
        if (canClaim) {
          claimBtnHtml = `<button type="button" class="btn btn-primary btn-sm btn-open-claim" data-id="${escapeHTML(item.id)}">Claim</button>`;
        } else if (alreadyClaimedByMe) {
          claimBtnHtml = `<button type="button" class="btn btn-outline btn-sm" disabled>Sudah Diajukan</button>`;
        } else if (isOwnReport) {
          claimBtnHtml = `<button type="button" class="btn btn-outline btn-sm" disabled>Laporan Anda</button>`;
        } else {
          claimBtnHtml = `<button type="button" class="btn btn-outline btn-sm" disabled>Sudah Diclaim</button>`;
        }
      }

      return `
        <article class="report-card">
          <div class="report-card-left">
            <div class="thumb-box">
              ${renderImageOrPlaceholder(item.barang?.foto, namaBarang, false)}
            </div>
            <div class="report-info">
              <div class="report-name">${escapeHTML(namaBarang)}</div>
              <div class="report-meta">Pelapor: ${escapeHTML(namaPelapor)} &bull; Lokasi: ${escapeHTML(item.barang?.lokasi || '-')}</div>
              <div class="badge-row">
                <span class="badge badge-${escapeHTML(item.jenis_laporan)}">${formatJenisLaporan(item.jenis_laporan)}</span>
                <span class="badge ${statusBadgeClass}">${formatStatusLaporan(item.status)}</span>
              </div>
            </div>
          </div>
          <div class="report-actions">
            <a href="detail-laporan.html?id=${encodeURIComponent(item.id)}" class="btn btn-primary btn-sm">Detail</a>
            ${claimBtnHtml}
          </div>
        </article>
      `;
    })
    .join('');

  contentArea.querySelectorAll('.btn-open-claim').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = cachedLaporan.find((l) => l.id === btn.dataset.id);
      if (target) openClaimModal(target);
    });
  });
}

async function fetchRiwayatClaim() {
  const isAdmin = currentProfile.tipe_user === 'admin';

  let query = supabase
    .from('claim')
    .select(`
      id,
      id_laporan,
      id_claim,
      jenis_claim,
      status,
      created_at,
      claimer:id_claim ( nim, nama, username ),
      laporan:id_laporan (
        id,
        jenis_laporan,
        status,
        barang:id_barang ( id, nama_barang, foto, lokasi )
      )
    `)
    .order('created_at', { ascending: false });

  if (!isAdmin) {
    query = query.eq('id_claim', currentProfile.nim);
  }

  const { data, error } = await query;

  if (error) {
    contentArea.innerHTML = `<div class="state-box">Gagal memuat riwayat claim: ${escapeHTML(error.message)}</div>`;
    return;
  }

  const claims = data || [];
  if (claims.length === 0) {
    contentArea.innerHTML = '<div class="state-box">Belum ada data riwayat claim.</div>';
    return;
  }

  if (isAdmin) {
    renderAdminRiwayat(claims);
  } else {
    renderUserRiwayat(claims);
  }
}

function renderUserRiwayat(claims) {
  contentArea.innerHTML = claims
    .map((c) => {
      const barang = c.laporan?.barang;
      const namaBarang = barang?.nama_barang || 'Tanpa Nama';
      const isPending = c.status === 'menunggu_acc';

      return `
        <article class="report-card">
          <div class="report-card-left">
            <div class="thumb-box">
              ${renderImageOrPlaceholder(barang?.foto, namaBarang, false)}
            </div>
            <div class="report-info">
              <div class="report-name">${escapeHTML(namaBarang)}</div>
              <div class="report-meta">Jenis Claim: ${escapeHTML(c.jenis_claim)}</div>
              <div class="badge-row">
                <span class="badge badge-${escapeHTML(c.status)}">${formatStatusClaim(c.status)}</span>
              </div>
            </div>
          </div>
          <div class="report-actions">
            <a href="detail-laporan.html?id=${encodeURIComponent(c.id_laporan)}" class="btn btn-primary btn-sm">Detail</a>
            ${
              isPending
                ? `<button type="button" class="btn btn-outline btn-sm btn-cancel-claim" data-id="${escapeHTML(c.id)}">Batal</button>`
                : ''
            }
          </div>
        </article>
      `;
    })
    .join('');

  contentArea.querySelectorAll('.btn-cancel-claim').forEach((btn) => {
    btn.addEventListener('click', () => handleCancelClaim(btn.dataset.id, btn));
  });
}

function renderAdminRiwayat(claims) {
  contentArea.innerHTML = claims
    .map((c) => {
      const barang = c.laporan?.barang;
      const namaBarang = barang?.nama_barang || 'Tanpa Nama';
      const namaClaimer = c.claimer?.nama || c.id_claim;
      const isPending = c.status === 'menunggu_acc';

      return `
        <article class="report-card">
          <div class="report-card-left">
            <div class="thumb-box">
              ${renderImageOrPlaceholder(barang?.foto, namaBarang, false)}
            </div>
            <div class="report-info">
              <div class="report-name">${escapeHTML(namaBarang)}</div>
              <div class="report-meta">Pengklaim: ${escapeHTML(namaClaimer)} (${escapeHTML(c.id_claim)})</div>
              <div class="badge-row">
                <span class="badge badge-${escapeHTML(c.status)}">${formatStatusClaim(c.status)}</span>
                <a href="detail-laporan.html?id=${encodeURIComponent(c.id_laporan)}" class="form-hint" style="margin-top:0;">Lihat Detail Laporan</a>
              </div>
            </div>
          </div>
          <div class="report-actions">
            ${
              isPending
                ? `
                  <button type="button" class="btn btn-primary btn-sm btn-admin-acc" data-id="${escapeHTML(c.id)}" data-decision="acc_terima">Setuju</button>
                  <button type="button" class="btn btn-secondary btn-sm btn-admin-acc" data-id="${escapeHTML(c.id)}" data-decision="acc_reject">Tidak Setuju</button>
                `
                : `<a href="detail-laporan.html?id=${encodeURIComponent(c.id_laporan)}" class="btn btn-outline btn-sm">Detail</a>`
            }
          </div>
        </article>
      `;
    })
    .join('');

  contentArea.querySelectorAll('.btn-admin-acc').forEach((btn) => {
    btn.addEventListener('click', () =>
      handleAdminDecision(btn.dataset.id, btn.dataset.decision, btn)
    );
  });
}

function openClaimModal(laporan) {
  pendingClaimTarget = laporan;
  const namaBarang = laporan.barang?.nama_barang || 'barang ini';
  claimModalDesc.textContent = `Anda akan mengajukan claim untuk "${namaBarang}".`;
  claimModal.classList.add('open');
}

function closeClaimModal() {
  pendingClaimTarget = null;
  claimModal.classList.remove('open');
}

async function handleConfirmClaim() {
  if (!pendingClaimTarget) return;

  const jenisClaim =
    pendingClaimTarget.jenis_laporan === 'menemukan' ? 'kehilangan' : 'menemukan';

  setButtonLoading(modalConfirmBtn, true, 'Mengirim...');
  try {
    const { error } = await supabase.from('claim').insert({
      id_laporan: pendingClaimTarget.id,
      id_claim: currentProfile.nim,
      jenis_claim: jenisClaim,
      status: 'menunggu_acc'
    });

    if (error) throw error;

    showToast('Claim berhasil dikirim dan menunggu persetujuan admin.', 'success');
    closeClaimModal();
    await fetchDaftarLaporan();
  } catch (err) {
    showToast(err.message || 'Gagal mengajukan claim.', 'error');
  } finally {
    setButtonLoading(modalConfirmBtn, false);
  }
}

async function handleCancelClaim(claimId, button) {
  setButtonLoading(button, true, 'Membatalkan...');
  try {
    const { error } = await supabase.from('claim').delete().eq('id', claimId);
    if (error) throw error;

    showToast('Claim berhasil dibatalkan.', 'success');
    await fetchRiwayatClaim();
  } catch (err) {
    showToast(err.message || 'Gagal membatalkan claim.', 'error');
    setButtonLoading(button, false);
  }
}

async function handleAdminDecision(claimId, decision, button) {
  setButtonLoading(button, true, 'Memproses...');
  try {
    const { error } = await supabase.rpc('proses_claim_admin', {
      p_claim_id: claimId,
      p_keputusan: decision
    });

    if (error) throw error;

    const msg =
      decision === 'acc_terima'
        ? 'Claim disetujui. Status laporan berubah menjadi diclaim.'
        : 'Claim telah ditolak.';
    showToast(msg, 'success');
    await fetchRiwayatClaim();
  } catch (err) {
    showToast(err.message || 'Gagal memproses keputusan admin.', 'error');
    setButtonLoading(button, false);
  }
}

init();
