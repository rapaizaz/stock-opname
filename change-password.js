/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - FIRST-LOGIN TEMPORARY PASSWORD CHANGE
 * Handles session validation, strong password evaluation, CSRF-protected update,
 * forced logout, and redirect to login.
 * =============================================================================
 */

(function () {
  'use strict';

  const apiConfig = window.OSTOCK_API_CONFIG;
  const HTTP_APP_ORIGIN = apiConfig
    ? apiConfig.resolveFrontendOrigin()
    : (window.location.protocol.startsWith('http') ? window.location.origin : 'http://localhost:3000');
  const API_BASE = apiConfig ? apiConfig.API_BASE_URL : `${HTTP_APP_ORIGIN}/api`;

  function resolveAppRedirect(targetPath, fallbackPath = 'index.html') {
    if (apiConfig && typeof apiConfig.resolveRedirectUrl === 'function') {
      return apiConfig.resolveRedirectUrl(targetPath, fallbackPath);
    }
    const cleanTarget = String(targetPath || fallbackPath).trim().replace(/^\/+/, '');
    return `${HTTP_APP_ORIGIN}/${cleanTarget}`;
  }

  const EYE_OPEN_SVG =
    '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle>';
  const EYE_CLOSED_SVG =
    '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line>';

  let activeUser = null;
  let csrfToken = null;
  let isSubmitting = false;

  const form = document.getElementById('changeTempPasswordForm');
  const currentPasswordEl = document.getElementById('currentPassword');
  const newPasswordEl = document.getElementById('newPassword');
  const confirmPasswordEl = document.getElementById('confirmPassword');

  const currentPasswordErr = document.getElementById('currentPasswordError');
  const newPasswordErr = document.getElementById('newPasswordError');
  const confirmPasswordErr = document.getElementById('confirmPasswordError');

  const alertBanner = document.getElementById('cpAlertBanner');
  const userChip = document.getElementById('cpUserChip');
  const userLabel = document.getElementById('cpUserLabel');
  const saveBtn = document.getElementById('savePasswordBtn');
  const logoutBtn = document.getElementById('cpLogoutBtn');

  const strengthBarFill = document.getElementById('strengthBarFill');
  const strengthLabelText = document.getElementById('strengthLabelText');
  const critLength = document.getElementById('critLength');
  const critCase = document.getElementById('critCase');
  const critNumber = document.getElementById('critNumber');
  const critDiff = document.getElementById('critDiff');
  const critMatch = document.getElementById('critMatch');
  const toastContainer = document.getElementById('toastContainer');

  function showToast(message, type = 'error') {
    if (!toastContainer) return;
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    const span = document.createElement('span');
    span.className = 'toast-message';
    span.textContent = message;
    toast.appendChild(span);
    toastContainer.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('toast-hiding');
      setTimeout(() => toast.remove(), 300);
    }, 3800);
  }

  function showAlert(message, type = 'error') {
    if (!alertBanner) return;
    alertBanner.textContent = message;
    alertBanner.className = `cp-alert-banner is-${type}`;
  }

  function clearAlert() {
    if (!alertBanner) return;
    alertBanner.textContent = '';
    alertBanner.className = 'cp-alert-banner';
  }

  function setFieldError(groupId, errEl, message) {
    const group = document.getElementById(groupId);
    if (group) group.classList.toggle('has-error', Boolean(message));
    if (errEl) errEl.textContent = message || '';
  }

  function clearAllErrors() {
    setFieldError('groupCurrentPassword', currentPasswordErr, '');
    setFieldError('groupNewPassword', newPasswordErr, '');
    setFieldError('groupConfirmPassword', confirmPasswordErr, '');
    clearAlert();
  }

  function bindPasswordToggles() {
    document.querySelectorAll('[data-toggle-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-toggle-target');
        const input = document.getElementById(targetId);
        if (!input) return;
        const willShow = input.type === 'password';
        input.type = willShow ? 'text' : 'password';
        const svg = btn.querySelector('svg');
        if (svg) {
          svg.innerHTML = willShow ? EYE_CLOSED_SVG : EYE_OPEN_SVG;
        }
        btn.setAttribute(
          'aria-label',
          willShow ? 'Sembunyikan password' : 'Tampilkan password'
        );
      });
    });
  }

  function evaluateStrengthAndCriteria() {
    const currentPwd = currentPasswordEl ? currentPasswordEl.value : '';
    const newPwd = newPasswordEl ? newPasswordEl.value : '';
    const confirmPwd = confirmPasswordEl ? confirmPasswordEl.value : '';

    const hasLength = newPwd.length >= 12;
    const hasLowerAndUpper = /[a-z]/.test(newPwd) && /[A-Z]/.test(newPwd);
    const hasDigit = /\d/.test(newPwd);
    const hasSymbol = /[^A-Za-z0-9]/.test(newPwd);
    const isDiff = newPwd.length > 0 && newPwd !== currentPwd;
    const isMatch = newPwd.length > 0 && confirmPwd.length > 0 && newPwd === confirmPwd;

    if (critLength) critLength.classList.toggle('valid', hasLength);
    if (critCase) critCase.classList.toggle('valid', hasLowerAndUpper);
    if (critNumber) critNumber.classList.toggle('valid', hasDigit);
    if (critDiff) critDiff.classList.toggle('valid', isDiff);
    if (critMatch) critMatch.classList.toggle('valid', isMatch);

    if (!newPwd) {
      if (strengthBarFill) {
        strengthBarFill.style.width = '0%';
        strengthBarFill.style.backgroundColor = '#cbd5e1';
      }
      if (strengthLabelText) {
        strengthLabelText.textContent = 'Belum diisi';
        strengthLabelText.style.color = '#64748b';
      }
      return { hasLength, hasLowerAndUpper, hasDigit, isDiff, isMatch };
    }

    let score = 0;
    if (hasLength) score += 1;
    if (hasLowerAndUpper) score += 1;
    if (hasDigit) score += 1;
    if (hasSymbol || newPwd.length >= 16) score += 1;

    const states = [
      { width: '22%', color: '#ef4444', text: 'Lemah' },
      { width: '48%', color: '#f59e0b', text: 'Cukup' },
      { width: '76%', color: '#3b82f6', text: 'Kuat' },
      { width: '100%', color: '#10b981', text: 'Sangat Kuat' }
    ];
    const idx = Math.max(0, Math.min(score - 1, 3));
    const chosen = score === 0 ? states[0] : states[idx];

    if (strengthBarFill) {
      strengthBarFill.style.width = chosen.width;
      strengthBarFill.style.backgroundColor = chosen.color;
    }
    if (strengthLabelText) {
      strengthLabelText.textContent = chosen.text;
      strengthLabelText.style.color = chosen.color;
    }

    return { hasLength, hasLowerAndUpper, hasDigit, isDiff, isMatch };
  }

  async function verifyTemporarySession() {
    if (window.location.protocol === 'file:') {
      window.location.replace(resolveAppRedirect('index.html', 'index.html'));
      return;
    }

    try {
      const response = await fetch(`${API_BASE}/auth/me`, {
        method: 'GET',
        credentials: 'include'
      });

      if (!response.ok) {
        window.location.replace(resolveAppRedirect('index.html', 'index.html'));
        return;
      }

      const data = await response.json();
      if (!data.authenticated || !data.user) {
        window.location.replace(resolveAppRedirect('index.html', 'index.html'));
        return;
      }

      if (!data.user.must_change_password) {
        window.location.replace(resolveAppRedirect('dashboard.html', 'dashboard.html'));
        return;
      }

      activeUser = data.user;
      csrfToken = data.csrfToken || null;

      if (userChip && userLabel) {
        const roleLabel = activeUser.role
          ? activeUser.role.charAt(0).toUpperCase() + activeUser.role.slice(1)
          : '';
        userLabel.textContent = `${activeUser.name} (${activeUser.username}) · ${roleLabel}`;
        userChip.style.display = 'inline-flex';
      }
    } catch (err) {
      showAlert('Gagal memverifikasi sesi server. Pastikan backend aktif.', 'error');
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (isSubmitting) return;
    clearAllErrors();

    const currentPassword = currentPasswordEl ? currentPasswordEl.value : '';
    const newPassword = newPasswordEl ? newPasswordEl.value : '';
    const confirmPassword = confirmPasswordEl ? confirmPasswordEl.value : '';

    let hasClientError = false;

    if (!currentPassword) {
      setFieldError('groupCurrentPassword', currentPasswordErr, 'Password sementara wajib diisi.');
      hasClientError = true;
    }

    const checks = evaluateStrengthAndCriteria();
    if (!newPassword) {
      setFieldError('groupNewPassword', newPasswordErr, 'Password baru wajib diisi.');
      hasClientError = true;
    } else if (!checks.hasLength || !checks.hasLowerAndUpper || !checks.hasDigit) {
      setFieldError(
        'groupNewPassword',
        newPasswordErr,
        'Password minimal 12 karakter dengan huruf besar, huruf kecil, dan angka.'
      );
      hasClientError = true;
    } else if (newPassword === currentPassword) {
      setFieldError(
        'groupNewPassword',
        newPasswordErr,
        'Password baru tidak boleh sama dengan password sementara.'
      );
      hasClientError = true;
    }

    if (!confirmPassword) {
      setFieldError('groupConfirmPassword', confirmPasswordErr, 'Konfirmasi password baru wajib diisi.');
      hasClientError = true;
    } else if (newPassword !== confirmPassword) {
      setFieldError('groupConfirmPassword', confirmPasswordErr, 'Konfirmasi password tidak cocok.');
      hasClientError = true;
    }

    if (hasClientError) return;

    isSubmitting = true;
    if (saveBtn) {
      saveBtn.classList.add('is-loading');
      saveBtn.disabled = true;
    }

    try {
      if (!csrfToken) {
        const csrfRes = await fetch(`${API_BASE}/auth/csrf-token`, {
          method: 'GET',
          credentials: 'include'
        });
        if (csrfRes.ok) {
          const csrfData = await csrfRes.json();
          csrfToken = csrfData.csrfToken;
        }
      }

      const res = await fetch(`${API_BASE}/auth/change-temporary-password`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {})
        },
        body: JSON.stringify({
          currentPassword,
          newPassword,
          confirmPassword
        })
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        const msg = data.message || 'Gagal memperbarui password. Silakan periksa kembali.';
        showAlert(msg, 'error');
        showToast(msg, 'error');
        if (msg.toLowerCase().includes('sementara') && msg.toLowerCase().includes('salah')) {
          setFieldError('groupCurrentPassword', currentPasswordErr, msg);
        }
        return;
      }

      const okMsg =
        data.message ||
        'Password baru berhasil disimpan. Silakan login kembali menggunakan password baru Anda.';
      showAlert(okMsg, 'success');
      showToast(okMsg, 'success');

      setTimeout(() => {
        window.location.replace(resolveAppRedirect(data.redirect || 'index.html?passwordChanged=1', 'index.html?passwordChanged=1'));
      }, 900);
    } catch (_err) {
      const netMsg = 'Koneksi ke server terputus. Coba beberapa saat lagi.';
      showAlert(netMsg, 'error');
      showToast(netMsg, 'error');
    } finally {
      isSubmitting = false;
      if (saveBtn) {
        saveBtn.classList.remove('is-loading');
        saveBtn.disabled = false;
      }
    }
  }

  async function handleLogout() {
    try {
      await fetch(`${API_BASE}/auth/logout`, {
        method: 'POST',
        credentials: 'include'
      });
    } catch (_e) {
      // Proceed to redirect even if network request fails
    }
    window.location.replace(resolveAppRedirect('index.html', 'index.html'));
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindPasswordToggles();
    evaluateStrengthAndCriteria();
    verifyTemporarySession();

    if (currentPasswordEl) {
      currentPasswordEl.addEventListener('input', evaluateStrengthAndCriteria);
    }
    if (newPasswordEl) {
      newPasswordEl.addEventListener('input', evaluateStrengthAndCriteria);
    }
    if (confirmPasswordEl) {
      confirmPasswordEl.addEventListener('input', evaluateStrengthAndCriteria);
    }
    if (form) {
      form.addEventListener('submit', handleSubmit);
    }
    if (logoutBtn) {
      logoutBtn.addEventListener('click', handleLogout);
    }
  });
})();

