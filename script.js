/**
 * PT ADITYA CREATIVES MANUFACTURING - LOGIN SCRIPT
 * Handles interactive animations, input validations, password toggle,
 * modals (Forgot Password & Contact Admin), demo quick-fill, and toasts.
 */

document.addEventListener('DOMContentLoaded', () => {
  // DOM Elements - Form & Inputs
  const loginForm = document.getElementById('loginForm');
  const usernameInput = document.getElementById('usernameInput');
  const passwordInput = document.getElementById('passwordInput');
  const usernameError = document.getElementById('usernameError');
  const passwordError = document.getElementById('passwordError');
  const submitLoginBtn = document.getElementById('submitLoginBtn');
  const togglePasswordBtn = document.getElementById('togglePasswordBtn');
  const eyeIcon = document.getElementById('eyeIcon');

  // Modals & Triggers
  const forgotPasswordLink = document.getElementById('forgotPasswordLink');
  const forgotPasswordModal = document.getElementById('forgotPasswordModal');
  const closeFpModal = document.getElementById('closeFpModal');
  const cancelFpBtn = document.getElementById('cancelFpBtn');
  const fpForm = document.getElementById('fpForm');
  const submitFpBtn = document.getElementById('submitFpBtn');
  const fpIdentityInput = document.getElementById('fpIdentityInput');

  const contactAdminBtn = document.getElementById('contactAdminBtn');
  const contactAdminModal = document.getElementById('contactAdminModal');
  const closeAdminModal = document.getElementById('closeAdminModal');
  const closeAdminModalBtn = document.getElementById('closeAdminModalBtn');

  // SSO Buttons
  const ssoMicrosoft = document.getElementById('ssoMicrosoft');
  const ssoGoogle = document.getElementById('ssoGoogle');

  // Demo Credentials Helper
  const demoBadgeToggle = document.getElementById('demoBadgeToggle');
  const demoDropdown = document.getElementById('demoDropdown');
  const demoChips = document.querySelectorAll('.demo-chip');

  // Toast Container
  const toastContainer = document.getElementById('toastContainer');

  /* ==========================================================================
     1. PASSWORD VISIBILITY TOGGLER
     ========================================================================== */
  let isPasswordVisible = false;

  togglePasswordBtn.addEventListener('click', () => {
    isPasswordVisible = !isPasswordVisible;
    passwordInput.type = isPasswordVisible ? 'text' : 'password';

    if (isPasswordVisible) {
      // Show slash icon (hide action)
      eyeIcon.innerHTML = `
        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
        <line x1="1" y1="1" x2="23" y2="23"></line>
      `;
      togglePasswordBtn.setAttribute('aria-label', 'Sembunyikan kata sandi');
    } else {
      // Show normal eye icon
      eyeIcon.innerHTML = `
        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
        <circle cx="12" cy="12" r="3"></circle>
      `;
      togglePasswordBtn.setAttribute('aria-label', 'Tampilkan kata sandi');
    }
  });

  /* ==========================================================================
     2. FORM VALIDATION & REAL BACKEND AUTHENTICATION (PHASE 3)
     ========================================================================== */
  const apiConfig = window.OSTOCK_API_CONFIG;
  const isFileProtocol = window.location.protocol === 'file:';
  const HTTP_APP_ORIGIN = apiConfig
    ? apiConfig.resolveFrontendOrigin()
    : (window.location.protocol.startsWith('http') ? window.location.origin : 'http://localhost:3000');
  const API_BASE = apiConfig ? apiConfig.API_BASE_URL : `${HTTP_APP_ORIGIN}/api`;
  const rememberMeCheckbox = document.getElementById('rememberMeCheckbox');

  function resolveAppRedirect(targetPath, fallbackPath = 'dashboard.html') {
    if (apiConfig && typeof apiConfig.resolveRedirectUrl === 'function') {
      return apiConfig.resolveRedirectUrl(targetPath, fallbackPath);
    }
    const cleanTarget = String(targetPath || fallbackPath).trim().replace(/^\/+/, '');
    return `${HTTP_APP_ORIGIN}/${cleanTarget}`;
  }

  async function redirectFileProtocolToHttp() {
    const targetLoginUrl = resolveAppRedirect('index.html', 'index.html');
    const healthProbeUrl = `${HTTP_APP_ORIGIN}/api/health`;
    try {
      await fetch(healthProbeUrl, { mode: 'no-cors', cache: 'no-store' });
      window.location.replace(targetLoginUrl);
      return true;
    } catch (_probeErr) {
      return false;
    }
  }

  // Never allow login flow via file://; redirect automatically to HTTP localhost when server is up
  if (isFileProtocol) {
    console.warn(`[ACM Warning] Halaman Login dibuka melalui protokol file://. Mengalihkan ke ${HTTP_APP_ORIGIN}/index.html agar session cookie & routing berjalan.`);
    setTimeout(() => {
      showToast(`Halaman dibuka via file://. Buka melalui ${HTTP_APP_ORIGIN}/index.html agar login & session berfungsi.`, 'warning');
    }, 300);
    redirectFileProtocolToHttp();
  }

  // Check active session once on page load without repetitive polling
  if (!isFileProtocol) {
    const loginParams = new URLSearchParams(window.location.search);
    if (loginParams.get('passwordChanged') === '1') {
      setTimeout(() => {
        showToast('Password berhasil diperbarui. Silakan login kembali dengan password baru Anda.', 'success');
      }, 200);
    }
    checkActiveSession();
  }

  async function checkActiveSession() {
    try {
      const res = await fetch(`${API_BASE}/auth/me`, {
        method: 'GET',
        credentials: 'include'
      });
      if (res.ok) {
        const data = await res.json();
        if (data.authenticated && data.user) {
          showToast(`Sesi aktif: ${data.user.name} (${data.user.role})`, 'info');
        }
      }
    } catch (e) {
      // Backend may be offline during static preview; log silently without user alarm
      console.debug('[ACM] Sesi aktif tidak dapat diperiksa (backend offline atau belum siap).');
    }
  }

  const clearErrors = () => {
    usernameError.textContent = '';
    passwordError.textContent = '';
    usernameInput.closest('.form-group').classList.remove('has-error');
    passwordInput.closest('.form-group').classList.remove('has-error');
  };

  [usernameInput, passwordInput].forEach(input => {
    input.addEventListener('input', () => {
      const group = input.closest('.form-group');
      if (group.classList.contains('has-error')) {
        group.classList.remove('has-error');
        if (input === usernameInput) usernameError.textContent = '';
        if (input === passwordInput) passwordError.textContent = '';
      }
    });
  });

  let isSubmitting = false;

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSubmitting) return; // Prevent multiple clicks or rapid Enter keypresses

    clearErrors();

    const username = usernameInput.value.trim();
    const password = passwordInput.value;
    const rememberMe = rememberMeCheckbox ? rememberMeCheckbox.checked : false;
    let isValid = true;

    if (!username) {
      usernameError.textContent = 'Username atau email wajib diisi';
      usernameInput.closest('.form-group').classList.add('has-error');
      isValid = false;
    }

    if (!password) {
      passwordError.textContent = 'Password wajib diisi';
      passwordInput.closest('.form-group').classList.add('has-error');
      isValid = false;
    }

    if (!isValid) {
      showToast('Harap periksa kembali isian username dan password Anda.', 'error');
      return;
    }

    if (isFileProtocol) {
      const redirected = await redirectFileProtocolToHttp();
      if (!redirected) {
        showToast(`Halaman tidak boleh dibuka lewat file://. Jalankan server lalu buka ${HTTP_APP_ORIGIN}/index.html.`, 'error');
      }
      return;
    }

    // Set loading state and guard flag
    isSubmitting = true;
    setButtonLoading(submitLoginBtn, true);

    try {
      const response = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        credentials: 'include', // Ensure HTTP-only session cookie is sent and received
        body: JSON.stringify({
          username,
          password,
          rememberMe
        })
      });

      const result = await response.json();
      setButtonLoading(submitLoginBtn, false);
      isSubmitting = false;

      if (response.ok && result.success) {
        showToast(`Login Berhasil! Selamat datang, ${result.user.name}.`, 'success');

        // Visual feedback on success
        submitLoginBtn.style.backgroundColor = '#10b981';
        submitLoginBtn.querySelector('.btn-text').textContent = '✓ Berhasil Masuk';

        const defaultTarget = result.mustChangePassword ? 'change-password.html' : 'dashboard.html';
        const redirectTarget = resolveAppRedirect(result.redirect || defaultTarget, defaultTarget);

        // Redirect using resolved HTTP frontend URL (never root-relative on file:// or C:/)
        setTimeout(() => {
          window.location.href = redirectTarget;
        }, 700);

      } else {
        // Backend rejection (wrong password, user not found, inactive account, rate limit)
        const errorMessage = result.message || 'Username/email atau password salah.';
        passwordError.textContent = errorMessage;
        passwordInput.closest('.form-group').classList.add('has-error');
        showToast(errorMessage, 'error');
        passwordInput.focus();
        passwordInput.select();
      }
    } catch (networkError) {
      setButtonLoading(submitLoginBtn, false);
      isSubmitting = false;

      // Log detailed connection diagnostic to browser console for verification
      console.error('[ACM Connection Diagnostic] Gagal terhubung ke backend:', {
        apiBase: API_BASE,
        targetEndpoint: `${API_BASE}/auth/login`,
        origin: window.location.origin,
        protocol: window.location.protocol,
        status: 'OFFLINE_OR_UNREACHABLE',
        originalError: networkError
      });

      if (isFileProtocol) {
        showToast('Koneksi diblokir oleh browser karena halaman dibuka via file://. Buka via http://localhost:3000/index.html atau Live Server (http://127.0.0.1:5500).', 'error');
      } else {
        showToast(`Gagal terhubung ke backend (${API_BASE}). Pastikan backend sedang berjalan.`, 'error');
      }
    }
  });

  function setButtonLoading(button, isLoading) {
    if (isLoading) {
      button.classList.add('is-loading');
      button.disabled = true;
    } else {
      button.classList.remove('is-loading');
      button.disabled = false;
    }
  }

  /* ==========================================================================
     3. MODAL LOGIC (Forgot Password & Contact Admin)
     ========================================================================== */
  function openModal(modal) {
    modal.classList.add('is-active');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closeModal(modal) {
    modal.classList.remove('is-active');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  // Navigation to Forgot Password and Contact Admin pages are handled natively via href links:
  // - forgotPasswordLink -> forgot-password.html
  // - contactAdminLink -> contact-admin.html

  // Close modals handlers if modal elements exist in DOM
  if (closeFpModal && cancelFpBtn) {
    [closeFpModal, cancelFpBtn].forEach(btn => {
      btn.addEventListener('click', () => closeModal(forgotPasswordModal));
    });
  }

  if (fpForm) {
    fpForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const identity = fpIdentityInput.value.trim();
      if (!identity) return;

      setButtonLoading(submitFpBtn, true);
      setTimeout(() => {
        setButtonLoading(submitFpBtn, false);
        closeModal(forgotPasswordModal);
        fpForm.reset();
        showToast(`Instruksi reset password telah dikirimkan ke: ${identity}`, 'success');
      }, 1100);
    });
  }

  if (closeAdminModal && closeAdminModalBtn) {
    [closeAdminModal, closeAdminModalBtn].forEach(btn => {
      btn.addEventListener('click', () => closeModal(contactAdminModal));
    });
  }

  // Close modals on clicking overlay backdrop
  [forgotPasswordModal, contactAdminModal].filter(Boolean).forEach(modal => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        closeModal(modal);
      }
    });
  });

  // ESC key closes any open modal
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (forgotPasswordModal && forgotPasswordModal.classList.contains('is-active')) closeModal(forgotPasswordModal);
      if (contactAdminModal && contactAdminModal.classList.contains('is-active')) closeModal(contactAdminModal);
      if (demoDropdown && demoDropdown.classList.contains('is-open')) demoDropdown.classList.remove('is-open');
    }
  });

  /* ==========================================================================
     4. SSO BUTTON INTERACTIONS
     ========================================================================== */
  if (ssoMicrosoft) {
    ssoMicrosoft.addEventListener('click', () => {
      showToast('Mengalihkan ke Microsoft Azure Active Directory SSO...', 'info');
    });
  }

  if (ssoGoogle) {
    ssoGoogle.addEventListener('click', () => {
      showToast('Mengalihkan ke Google Workspace Enterprise SSO...', 'info');
    });
  }

  /* ==========================================================================
     5. DEMO CREDENTIAL QUICK FILL (Optional / Guarded)
     ========================================================================== */
  if (demoBadgeToggle && demoDropdown) {
    demoBadgeToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      demoDropdown.classList.toggle('is-open');
    });

    document.addEventListener('click', (e) => {
      if (!demoBadgeToggle.contains(e.target) && !demoDropdown.contains(e.target)) {
        demoDropdown.classList.remove('is-open');
      }
    });

    if (demoChips) {
      demoChips.forEach(chip => {
        chip.addEventListener('click', () => {
          const user = chip.dataset.user;
          const pass = chip.dataset.pass;
          usernameInput.value = user;
          passwordInput.value = pass;
          clearErrors();
          demoDropdown.classList.remove('is-open');
          showToast(`Kredensial '${user}' berhasil diisikan. Tekan Login untuk mencoba.`, 'info');
          usernameInput.focus();
        });
      });
    }
  }

  /* ==========================================================================
     6. TOAST NOTIFICATION SYSTEM (Deduplicated & Single Instance for Errors)
     ========================================================================== */
  function showToast(message, type = 'info', duration = 3800) {
    if (!toastContainer) return;

    // Check if an identical message is already displayed and active
    const activeToasts = Array.from(toastContainer.querySelectorAll('.toast'));
    const isDuplicate = activeToasts.some(t => {
      const msgEl = t.querySelector('.toast-message');
      return msgEl && msgEl.textContent.trim() === message.trim() && !t.classList.contains('toast-hiding');
    });

    if (isDuplicate) {
      return; // Suppress duplicate notifications to avoid clutter
    }

    // Ensure at most ONE error toast is visible at any time
    if (type === 'error') {
      const existingErrors = toastContainer.querySelectorAll('.toast-error:not(.toast-hiding)');
      existingErrors.forEach(errToast => {
        errToast.classList.add('toast-hiding');
        setTimeout(() => errToast.remove(), 250);
      });
    }

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.setAttribute('role', 'alert');

    let iconSvg = '';
    if (type === 'success') {
      iconSvg = `
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#10b981" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="20 6 9 17 4 12"></polyline>
        </svg>
      `;
    } else if (type === 'error') {
      iconSvg = `
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#ef4444" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10"></circle>
          <line x1="12" y1="8" x2="12" y2="12"></line>
          <line x1="12" y1="16" x2="12.01" y2="16"></line>
        </svg>
      `;
    } else if (type === 'warning') {
      iconSvg = `
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#f59e0b" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
          <line x1="12" y1="9" x2="12" y2="13"></line>
          <line x1="12" y1="17" x2="12.01" y2="17"></line>
        </svg>
      `;
    } else {
      iconSvg = `
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#00b5b8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10"></circle>
          <line x1="12" y1="16" x2="12" y2="12"></line>
          <line x1="12" y1="8" x2="12.01" y2="8"></line>
        </svg>
      `;
    }

    toast.innerHTML = `
      <div class="toast-icon">${iconSvg}</div>
      <div class="toast-message">${message}</div>
    `;

    // Click to dismiss immediately
    toast.style.cursor = 'pointer';
    toast.title = 'Klik untuk menutup';
    toast.addEventListener('click', () => {
      toast.classList.add('toast-hiding');
      setTimeout(() => toast.remove(), 250);
    });

    toastContainer.appendChild(toast);

    setTimeout(() => {
      if (toast.parentNode) {
        toast.classList.add('toast-hiding');
        setTimeout(() => toast.remove(), 250);
      }
    }, duration);
  }
});
