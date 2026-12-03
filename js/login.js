import { loginUser, redirectIfAuthenticated } from './auth.js';
import { setButtonLoading } from './utils.js';

redirectIfAuthenticated();

const form = document.getElementById('login-form');
const errorBox = document.getElementById('login-error');
const submitBtn = document.getElementById('login-submit');

const urlParams = new URLSearchParams(window.location.search);
const redirectErr = urlParams.get('err');
if (redirectErr) {
  errorBox.textContent = redirectErr;
  errorBox.classList.add('show');
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  errorBox.classList.remove('show');
  errorBox.textContent = '';

  const username = document.getElementById('username').value;
  const password = document.getElementById('password').value;

  setButtonLoading(submitBtn, true, 'Masuk...');
  try {
    await loginUser({ username, password });
    window.location.replace('beranda.html');
  } catch (err) {
    errorBox.textContent = err.message || 'Gagal login.';
    errorBox.classList.add('show');
  } finally {
    setButtonLoading(submitBtn, false);
  }
});
