// ============================================================================
// Modul Autentikasi & Session Guard (Supabase Auth + public.users)
// ============================================================================

import { supabase } from './supabaseClient.js';

export function toInternalEmail(username) {
  return `${username.trim().toLowerCase()}@kelompokenam.com`;
}

export function validateUsername(username) {
  const clean = username.trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{1,28}[a-zA-Z0-9]$/.test(clean)) {
    return false;
  }
  return !clean.includes('..');
}

export async function redirectIfAuthenticated() {
  const params = new URLSearchParams(window.location.search);
  if (params.has('err')) return;

  const { data } = await supabase.auth.getSession();
  if (data?.session) {
    window.location.replace('beranda.html');
  }
}

function redirectToLoginWithError(message) {
  window.location.replace(`index.html?err=${encodeURIComponent(message)}`);
}

export async function requireAuth() {
  if (window.location.protocol === 'file:') {
    redirectToLoginWithError('Aplikasi harus dijalankan lewat HTTP server lokal (mis. Live Server), bukan file://.');
    return null;
  }

  const { data, error } = await supabase.auth.getSession();
  if (error || !data?.session) {
    redirectToLoginWithError('Sesi login tidak ditemukan atau telah berakhir. Silakan login kembali.');
    return null;
  }

  const session = data.session;
  const { data: profile, error: profileError } = await supabase
    .from('users')
    .select('nim, auth_id, nama, username, tipe_user')
    .eq('auth_id', session.user.id)
    .single();

  if (profileError || !profile) {
    await supabase.auth.signOut();
    const detail =
      profileError?.code === 'PGRST116'
        ? 'Data profil tidak ditemukan di tabel users. Pastikan migrasi SQL (001-003) sudah dijalankan dan akun terdaftar lewat halaman Register.'
        : `Gagal memuat profil user: ${profileError?.message || 'Profil kosong'}`;
    redirectToLoginWithError(detail);
    return null;
  }

  return { session, profile };
}

export async function registerUser({ nim, nama, username, password }) {
  const cleanNim = nim.trim();
  const cleanNama = nama.trim();
  const cleanUsername = username.trim().toLowerCase();

  if (!cleanNim || !cleanNama || !cleanUsername || !password) {
    throw new Error('Semua field wajib diisi.');
  }
  if (!validateUsername(cleanUsername)) {
    throw new Error('Username hanya boleh huruf, angka, titik, garis bawah, atau strip (3-30 karakter).');
  }
  if (password.length < 6) {
    throw new Error('Password minimal 6 karakter.');
  }

  const email = toInternalEmail(cleanUsername);

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        nim: cleanNim,
        nama: cleanNama,
        username: cleanUsername
      }
    }
  });

  if (error) {
    if (
      error.message.toLowerCase().includes('already registered') ||
      error.message.toLowerCase().includes('database error')
    ) {
      throw new Error('NIM atau username sudah terdaftar. Gunakan yang lain.');
    }
    throw new Error(error.message);
  }

  return data;
}

export async function loginUser({ username, password }) {
  const cleanUsername = username.trim().toLowerCase();
  if (!cleanUsername || !password) {
    throw new Error('Username dan password wajib diisi.');
  }

  const email = toInternalEmail(cleanUsername);
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    if (error.message.toLowerCase().includes('email not confirmed')) {
      throw new Error('Email belum dikonfirmasi. Matikan "Confirm email" di Supabase Dashboard -> Authentication -> Providers -> Email.');
    }
    throw new Error('Username atau password salah.');
  }

  const { data: profile, error: profileError } = await supabase
    .from('users')
    .select('nim, auth_id, nama, username, tipe_user')
    .eq('auth_id', data.user.id)
    .single();

  if (profileError || !profile) {
    await supabase.auth.signOut();
    if (profileError?.code === 'PGRST116') {
      throw new Error('Akun login valid, tetapi data profil belum ada di tabel public.users. Pastikan migrasi 001-003 sudah dijalankan dan daftar ulang lewat halaman Register.');
    }
    throw new Error(`Login berhasil, tetapi gagal membaca tabel users: ${profileError?.message || 'Profil tidak ditemukan.'}`);
  }

  return data;
}

export async function logoutUser() {
  await supabase.auth.signOut();
  window.location.replace('index.html');
}
