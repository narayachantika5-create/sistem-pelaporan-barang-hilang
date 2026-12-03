import { registerUser, redirectIfAuthenticated } from './auth.js';
import { setButtonLoading } from './utils.js';

redirectIfAuthenticated();

const form = document.getElementById('register-form');
const errorBox = document.getElementById('register-error');
const submitBtn = document.getElementById('register-submit');

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  errorBox.classList.remove('show');
  errorBox.textContent = '';

  const nim = document.getElementById('nim').value;
  const nama = document.getElementById('nama').value;
  const username = document.getElementById('username').value;
  const password = document.getElementById('password').value;

  setButtonLoading(submitBtn, true, 'Mendaftar...');
  try {
    const result = await registerUser({ nim, nama, username, password });
    if (result?.session) {
      window.location.replace('beranda.html');
    } else {
      alert('Registrasi berhasil! Silakan login dengan akun Anda.');
      window.location.replace('index.html');
    }
  } catch (err) {
    errorBox.textContent = err.message || 'Gagal mendaftar.';
    errorBox.classList.add('show');
  } finally {
    setButtonLoading(submitBtn, false);
  }
});
