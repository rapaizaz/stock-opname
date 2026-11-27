/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - PROFIL SAYA LOGIC
 * Integrates Profile Banner, 4 Tabs, Account Edit, Avatar Upload, Password
 * Change, Active MySQL Sessions, Activity Audit Trail, and Real Preferences.
 * =============================================================================
 */

document.addEventListener('DOMContentLoaded', () => {
  'use strict';

  const apiConfig = window.OSTOCK_API_CONFIG;
  const accountMenu = window.OSTOCK_ACCOUNT_MENU;
  const resolveRedirect = (path, fallback = 'index.html') =>
    apiConfig && typeof apiConfig.resolveRedirectUrl === 'function'
      ? apiConfig.resolveRedirectUrl(path, fallback)
      : path;

  if (window.location.protocol === 'file:') {
    window.location.replace(resolveRedirect('index.html', 'index.html'));
    return;
  }

  const ENDPOINTS = apiConfig.ENDPOINTS;
  const apiFetch = apiConfig.apiFetch;

  const state = {
    profile: null,
    preferences: null,
    capabilities: {},
    activeTab: 'account',
    isEditingAccount: false,
    activitiesPage: 1,
    activitiesLimit: 10
  };

  // Layout & Navigation Elements
  const appLayout = document.getElementById('appLayout');
  const hamburgerBtn = document.getElementById('hamburgerBtn');
  const sidebarDrawer = document.getElementById('sidebarDrawer');
  const sidebarOverlay = document.getElementById('sidebarOverlay');
  const sidebarCloseBtn = document.getElementById('sidebarCloseBtn');
  const notificationBtn = document.getElementById('notificationBtn');
  const notificationDropdown = document.getElementById('notificationDropdown');
  const userDropdown = document.getElementById('userDropdown');
  const logoutBtn = document.getElementById('logoutBtn');
  const toastContainer = document.getElementById('toastContainer');

  // Alert Banner
  const profileAlertBanner = document.getElementById('profileAlertBanner');
  const profileAlertMessage = document.getElementById('profileAlertMessage');

  // Banner Elements
  const bannerAvatarBox = document.getElementById('bannerAvatarBox');
  const btnChangeAvatar = document.getElementById('btnChangeAvatar');
  const avatarActionMenu = document.getElementById('avatarActionMenu');
  const btnUploadNewAvatar = document.getElementById('btnUploadNewAvatar');
  const btnRemoveAvatar = document.getElementById('btnRemoveAvatar');
  const avatarFileInput = document.getElementById('avatarFileInput');
  const bannerUserName = document.getElementById('bannerUserName');
  const bannerUserRole = document.getElementById('bannerUserRole');
  const bannerUserEmail = document.getElementById('bannerUserEmail');
  const bannerCompany = document.getElementById('bannerCompany');
  const bannerStatusPill = document.getElementById('bannerStatusPill');
  const bannerStatusText = document.getElementById('bannerStatusText');
  const bannerCreatedAt = document.getElementById('bannerCreatedAt');

  // Tabs
  const tabButtons = Array.from(document.querySelectorAll('.profile-tab-btn'));
  const tabPanels = {
    account: document.getElementById('tabPanelAccount'),
    security: document.getElementById('tabPanelSecurity'),
    activities: document.getElementById('tabPanelActivities'),
    preferences: document.getElementById('tabPanelPreferences')
  };

  // Account Tab Elements
  const personalInfoForm = document.getElementById('personalInfoForm');
  const inputFullName = document.getElementById('inputFullName');
  const inputEmail = document.getElementById('inputEmail');
  const inputUsername = document.getElementById('inputUsername');
  const emailVerificationHint = document.getElementById('emailVerificationHint');
  const emailConfirmPasswordGroup = document.getElementById('emailConfirmPasswordGroup');
  const inputEmailCurrentPassword = document.getElementById('inputEmailCurrentPassword');
  const btnEditPersonalInfo = document.getElementById('btnEditPersonalInfo');
  const btnSavePersonalInfo = document.getElementById('btnSavePersonalInfo');
  const btnCancelPersonalInfo = document.getElementById('btnCancelPersonalInfo');
  const errFullName = document.getElementById('errFullName');
  const errEmail = document.getElementById('errEmail');

  const pendingEmailBox = document.getElementById('pendingEmailBox');
  const pendingEmailDesc = document.getElementById('pendingEmailDesc');
  const pendingEmailOtpInput = document.getElementById('pendingEmailOtpInput');
  const btnVerifyEmailOtp = document.getElementById('btnVerifyEmailOtp');
  const btnCancelPendingEmail = document.getElementById('btnCancelPendingEmail');

  const metaRoleBadge = document.getElementById('metaRoleBadge');
  const metaWarehouse = document.getElementById('metaWarehouse');
  const metaLastLogin = document.getElementById('metaLastLogin');
  const metaLastDevice = document.getElementById('metaLastDevice');
  const metaStatusBadge = document.getElementById('metaStatusBadge');

  // Security Tab Elements
  const changePasswordForm = document.getElementById('changePasswordForm');
  const inputCurrentPassword = document.getElementById('inputCurrentPassword');
  const inputNewPassword = document.getElementById('inputNewPassword');
  const inputConfirmNewPassword = document.getElementById('inputConfirmNewPassword');
  const errChangePassword = document.getElementById('errChangePassword');
  const btnSubmitPassword = document.getElementById('btnSubmitPassword');
  const chkLen = document.getElementById('chkLen');
  const chkUpperLowerDigit = document.getElementById('chkUpperLowerDigit');
  const chkMatch = document.getElementById('chkMatch');
  const sessionsList = document.getElementById('sessionsList');
  const btnRefreshSessions = document.getElementById('btnRefreshSessions');

  // Activities Tab Elements
  const filterActivityType = document.getElementById('filterActivityType');
  const filterActivityStart = document.getElementById('filterActivityStart');
  const filterActivityEnd = document.getElementById('filterActivityEnd');
  const btnResetActivityFilter = document.getElementById('btnResetActivityFilter');
  const optActivityUsers = document.getElementById('optActivityUsers');
  const activitiesTableBody = document.getElementById('activitiesTableBody');
  const activitiesPaginationSummary = document.getElementById('activitiesPaginationSummary');
  const activitiesPaginationControls = document.getElementById('activitiesPaginationControls');

  // Preferences Tab Elements
  const preferencesForm = document.getElementById('preferencesForm');
  const prefDateFormat = document.getElementById('prefDateFormat');
  const prefRowsPerPage = document.getElementById('prefRowsPerPage');
  const prefInAppNotifications = document.getElementById('prefInAppNotifications');
  const btnSavePreferences = document.getElementById('btnSavePreferences');

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text === undefined || text === null ? '' : String(text);
    return div.innerHTML;
  }

  function showToast(message, type = 'info') {
    if (!toastContainer) return;
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    toastContainer.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      toast.style.transition = 'all 0.25s ease';
      setTimeout(() => toast.remove(), 250);
    }, 3200);
  }

  function showBannerAlert(message, type = 'success') {
    if (!profileAlertBanner || !profileAlertMessage) return;
    profileAlertBanner.className = `profile-alert-banner is-${type}`;
    profileAlertMessage.textContent = message;
    profileAlertBanner.style.display = 'flex';
  }

  function hideBannerAlert() {
    if (profileAlertBanner) profileAlertBanner.style.display = 'none';
  }

  /* =========================================================================
     1. SIDEBAR, NOTIFICATIONS & LOGOUT (Delegated to Unified window.OSTOCK_SIDEBAR)
     ========================================================================= */
  function openSidebar() {
    if (window.OSTOCK_SIDEBAR) window.OSTOCK_SIDEBAR.open();
  }

  function closeSidebar() {
    if (window.OSTOCK_SIDEBAR) window.OSTOCK_SIDEBAR.close();
  }

  if (notificationBtn && notificationDropdown) {
    notificationBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      notificationDropdown.classList.toggle('is-open');
      if (userDropdown) userDropdown.classList.remove('is-open', 'active');
    });
  }

  document.addEventListener('click', (e) => {
    if (notificationDropdown && notificationBtn && !notificationDropdown.contains(e.target) && !notificationBtn.contains(e.target)) {
      notificationDropdown.classList.remove('is-open');
    }
    if (
      avatarActionMenu &&
      avatarActionMenu.classList.contains('is-open') &&
      !avatarActionMenu.contains(e.target) &&
      !btnChangeAvatar.contains(e.target)
    ) {
      avatarActionMenu.classList.remove('is-open');
      btnChangeAvatar.setAttribute('aria-expanded', 'false');
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (window.innerWidth <= 768) {
        closeSidebar();
      }
      if (notificationDropdown) notificationDropdown.classList.remove('is-open');
      if (avatarActionMenu) {
        avatarActionMenu.classList.remove('is-open');
        btnChangeAvatar.setAttribute('aria-expanded', 'false');
      }
    }
  });

  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      try {
        await apiFetch(ENDPOINTS.auth.logout, { method: 'POST', body: {} });
      } catch (_err) {
        // Ignore error and redirect to login
      }
      window.location.href = resolveRedirect('index.html', 'index.html');
    });
  }

  /* =========================================================================
     2. TAB NAVIGATION & URL QUERY SYNC
     ========================================================================= */
  const VALID_TABS = new Set(['account', 'security', 'activities', 'preferences']);

  function resolveTabFromUrl() {
    const params = new URLSearchParams(window.location.search || '');
    const queryTab = (params.get('tab') || '').trim().toLowerCase();
    if (VALID_TABS.has(queryTab)) return queryTab;
    const hashTab = window.location.hash.replace(/^#/, '').trim().toLowerCase();
    if (VALID_TABS.has(hashTab)) return hashTab;
    return 'account';
  }

  function switchTab(tabName, { pushUrl = true } = {}) {
    const target = VALID_TABS.has(tabName) ? tabName : 'account';
    state.activeTab = target;

    tabButtons.forEach((btn) => {
      const isActive = btn.dataset.tab === target;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });

    Object.entries(tabPanels).forEach(([key, panel]) => {
      if (!panel) return;
      panel.classList.toggle('is-active', key === target);
    });

    if (pushUrl) {
      const url = target === 'account' ? 'profile.html' : `profile.html?tab=${encodeURIComponent(target)}`;
      window.history.replaceState({ tab: target }, '', url);
    }

    if (accountMenu) accountMenu.highlightCurrentDropdownItem();

    if (target === 'security') {
      loadActiveSessions();
    } else if (target === 'activities') {
      loadActivities();
    }
  }

  window.__OSTOCK_HANDLE_PROFILE_LINK__ = (href) => {
    const url = new URL(href, window.location.href);
    const tab = url.searchParams.get('tab') || 'account';
    switchTab(tab, { pushUrl: true });
  };

  tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      switchTab(btn.dataset.tab);
    });
  });

  window.addEventListener('popstate', () => {
    switchTab(resolveTabFromUrl(), { pushUrl: false });
  });

  /* =========================================================================
     3. PROFILE HYDRATION & REAL DATA RENDERING
     ========================================================================= */
  const HERO_DEFAULT_SVG =
    '<svg width="46" height="46" viewBox="0 0 24 24" fill="#FFFFFF" aria-hidden="true">' +
    '<path d="M12 12c2.485 0 4.5-2.015 4.5-4.5S14.485 3 12 3 7.5 5.015 7.5 7.5 9.515 12 12 12zm0 2.25c-3.007 0-9 1.508-9 4.5V21h18v-2.25c0-2.992-5.993-4.5-9-4.5z"/>' +
    '</svg>';

  function renderBannerAvatar(avatarUrl, userName) {
    if (!bannerAvatarBox) return;
    if (!avatarUrl) {
      bannerAvatarBox.innerHTML = HERO_DEFAULT_SVG;
      if (btnRemoveAvatar) btnRemoveAvatar.style.display = 'none';
      return;
    }

    const apiOrigin = apiConfig.API_BASE_URL.replace(/\/api\/?$/, '');
    const fullSrc = /^https?:\/\//i.test(avatarUrl)
      ? avatarUrl
      : `${apiOrigin}${avatarUrl.startsWith('/') ? '' : '/'}${avatarUrl}`;

    const img = document.createElement('img');
    img.alt = `Foto profil ${userName || 'pengguna'}`;
    img.src = fullSrc;
    img.onerror = function () {
      bannerAvatarBox.innerHTML = HERO_DEFAULT_SVG;
    };
    bannerAvatarBox.innerHTML = '';
    bannerAvatarBox.appendChild(img);
    if (btnRemoveAvatar) btnRemoveAvatar.style.display = 'flex';
  }

  function formatLastLogin(rawTimestamp) {
    if (!rawTimestamp) return 'Belum tersedia';
    const d = new Date(rawTimestamp);
    if (Number.isNaN(d.getTime())) return 'Belum tersedia';
    const now = new Date();
    const isSameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    const formatted = apiConfig.formatDateByPreference(d, { includeTime: true });
    return isSameDay ? `Hari ini, ${formatted}` : formatted;
  }

  function applyRolePillClass(el, role) {
    if (!el) return;
    const clean = String(role || '').toLowerCase();
    el.classList.remove('is-blue', 'is-amber', 'is-purple', 'is-slate');
    if (clean === 'admin') el.classList.add('is-blue');
    else if (clean === 'operator') el.classList.add('is-amber');
    else if (clean === 'pimpinan') el.classList.add('is-purple');
    else el.classList.add('is-slate');
  }

  function applyProfilePayload(payload) {
    if (!payload || !payload.user) return;
    const user = payload.user;
    const prefs = payload.preferences || state.preferences || {};
    const caps = payload.capabilities || state.capabilities || {};

    state.profile = user;
    state.preferences = prefs;
    state.capabilities = caps;
    state.activitiesLimit = Number(prefs.rows_per_page) || 10;

    if (apiConfig.setUserPreferences) {
      apiConfig.setUserPreferences(prefs);
    }
    if (accountMenu) {
      accountMenu.applyProfileSummaryToNavbar(user, prefs);
    }

    const roleLabel = accountMenu ? accountMenu.formatRoleLabel(user.role) : user.role;

    // Hero Banner
    bannerUserName.textContent = user.name || '-';
    bannerUserRole.textContent = roleLabel;
    bannerCompany.textContent = user.company || 'PT Aditya Creatives Manufacturing';
    bannerUserEmail.textContent = user.email || '-';
    bannerCreatedAt.textContent = user.created_at
      ? apiConfig.formatDateByPreference(user.created_at)
      : 'Belum tersedia';

    const isActive = Boolean(user.is_active);
    bannerStatusPill.classList.toggle('is-inactive', !isActive);
    bannerStatusText.textContent = isActive ? 'Akun Aktif' : 'Akun Nonaktif';

    renderBannerAvatar(user.avatar_url || null, user.name);

    // Account Info Card
    if (!state.isEditingAccount) {
      inputFullName.value = user.name || '';
      inputEmail.value = user.email || '';
      inputUsername.value = user.username || '';
    }

    if (emailVerificationHint) {
      emailVerificationHint.textContent = caps.smtpConfigured
        ? 'Mengubah alamat email akan mengirimkan kode OTP verifikasi ke email baru Anda.'
        : 'Layanan verifikasi SMTP belum aktif — perubahan email login memerlukan konfirmasi password saat ini.';
    }

    if (pendingEmailBox) {
      if (user.pending_email) {
        pendingEmailDesc.textContent = `Kode verifikasi 6 digit telah dikirim ke ${user.pending_email}. Masukkan kode di bawah untuk menyelesaikan perubahan email.`;
        pendingEmailBox.style.display = 'block';
      } else {
        pendingEmailBox.style.display = 'none';
      }
    }

    // Account Read-Only Metadata Card
    metaRoleBadge.textContent = roleLabel;
    applyRolePillClass(metaRoleBadge, user.role);
    metaWarehouse.textContent = user.warehouse_assignment || 'Belum tersedia';
    metaLastLogin.textContent = formatLastLogin(user.last_login_at);
    metaLastDevice.textContent = user.last_login_device || 'Belum tersedia';
    metaStatusBadge.textContent = isActive ? 'Aktif' : 'Nonaktif';
    metaStatusBadge.classList.remove('is-green', 'is-red');
    metaStatusBadge.classList.add(isActive ? 'is-green' : 'is-red');

    // Activities filter visibility for non-admin
    if (optActivityUsers) {
      optActivityUsers.hidden = String(user.role || '').toLowerCase() !== 'admin';
    }

    // Preferences Tab sync
    if (prefDateFormat && prefs.date_format) prefDateFormat.value = prefs.date_format;
    if (prefRowsPerPage && prefs.rows_per_page) prefRowsPerPage.value = String(prefs.rows_per_page);
    if (prefInAppNotifications) {
      prefInAppNotifications.checked = prefs.in_app_notifications !== false;
    }
  }

  async function loadProfileInitial() {
    try {
      const res = await apiFetch(ENDPOINTS.profile.base, { method: 'GET' });
      if (res.status === 401) {
        window.location.replace(resolveRedirect('index.html', 'index.html'));
        return;
      }
      if (res.status === 403 && res.data && res.data.code === 'PASSWORD_CHANGE_REQUIRED') {
        window.location.replace(resolveRedirect('change-password.html', 'change-password.html'));
        return;
      }
      if (!res.ok || !res.data || !res.data.user) {
        showBannerAlert(
          (res.data && res.data.message) || 'Gagal memuat data profil dari server.',
          'error'
        );
        return;
      }

      applyProfilePayload(res.data);
      const initialTab = resolveTabFromUrl();
      switchTab(initialTab, { pushUrl: false });
    } catch (_err) {
      showBannerAlert('Terjadi kesalahan koneksi saat memuat profil.', 'error');
    }
  }

  /* =========================================================================
     4. INFORMASI PRIBADI EDIT & SAVE
     ========================================================================= */
  function setPersonalInfoEditMode(editing) {
    state.isEditingAccount = Boolean(editing);
    inputFullName.readOnly = !editing;
    inputEmail.readOnly = !editing;
    errFullName.classList.remove('is-visible');
    errEmail.classList.remove('is-visible');

    if (editing) {
      btnEditPersonalInfo.style.display = 'none';
      btnSavePersonalInfo.style.display = 'inline-flex';
      btnCancelPersonalInfo.style.display = 'inline-flex';
      inputFullName.focus();
    } else {
      btnEditPersonalInfo.style.display = 'inline-flex';
      btnSavePersonalInfo.style.display = 'none';
      btnCancelPersonalInfo.style.display = 'none';
      emailConfirmPasswordGroup.style.display = 'none';
      inputEmailCurrentPassword.value = '';
      if (state.profile) {
        inputFullName.value = state.profile.name || '';
        inputEmail.value = state.profile.email || '';
      }
    }
  }

  function syncEmailPasswordPromptVisibility() {
    if (!state.isEditingAccount || !state.profile) return;
    const oldEmail = String(state.profile.email || '').trim().toLowerCase();
    const nextEmail = String(inputEmail.value || '').trim().toLowerCase();
    const changed = nextEmail && nextEmail !== oldEmail;
    emailConfirmPasswordGroup.style.display = changed ? 'block' : 'none';
    if (!changed) {
      inputEmailCurrentPassword.value = '';
    }
  }

  if (btnEditPersonalInfo) {
    btnEditPersonalInfo.addEventListener('click', () => {
      hideBannerAlert();
      setPersonalInfoEditMode(true);
    });
  }

  if (btnCancelPersonalInfo) {
    btnCancelPersonalInfo.addEventListener('click', () => {
      setPersonalInfoEditMode(false);
    });
  }

  if (inputEmail) {
    inputEmail.addEventListener('input', syncEmailPasswordPromptVisibility);
  }

  if (personalInfoForm) {
    personalInfoForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.isEditingAccount) return;

      errFullName.classList.remove('is-visible');
      errEmail.classList.remove('is-visible');
      hideBannerAlert();

      const cleanName = inputFullName.value.trim();
      const cleanEmail = inputEmail.value.trim().toLowerCase();
      const oldEmail = String((state.profile && state.profile.email) || '').trim().toLowerCase();
      const isEmailChanged = cleanEmail !== oldEmail;

      if (cleanName.length < 2 || cleanName.length > 100) {
        errFullName.textContent = 'Nama lengkap harus 2 - 100 karakter.';
        errFullName.classList.add('is-visible');
        return;
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        errEmail.textContent = 'Format alamat email tidak valid.';
        errEmail.classList.add('is-visible');
        return;
      }

      const payload = { name: cleanName, email: cleanEmail };
      if (isEmailChanged) {
        if (!inputEmailCurrentPassword.value) {
          showBannerAlert('Masukkan password saat ini untuk mengubah alamat email.', 'error');
          inputEmailCurrentPassword.focus();
          return;
        }
        payload.currentPassword = inputEmailCurrentPassword.value;
      }

      btnSavePersonalInfo.disabled = true;
      btnSavePersonalInfo.textContent = 'Menyimpan...';

      try {
        const res = await apiFetch(ENDPOINTS.profile.base, {
          method: 'PATCH',
          body: payload
        });

        if (!res.ok) {
          const msg = (res.data && res.data.message) || 'Gagal memperbarui profil.';
          showBannerAlert(msg, 'error');
          return;
        }

        setPersonalInfoEditMode(false);
        applyProfilePayload(res.data);

        const successMsg =
          (res.data && res.data.message) || 'Informasi pribadi berhasil diperbarui.';
        showToast(successMsg, 'success');
        if (res.data && res.data.requiresEmailVerification) {
          showBannerAlert(successMsg, 'warning');
        }
      } catch (_err) {
        showBannerAlert('Gagal terhubung ke server saat menyimpan profil.', 'error');
      } finally {
        btnSavePersonalInfo.disabled = false;
        btnSavePersonalInfo.textContent = 'Simpan Perubahan';
      }
    });
  }

  if (btnVerifyEmailOtp) {
    btnVerifyEmailOtp.addEventListener('click', async () => {
      const otp = (pendingEmailOtpInput.value || '').trim();
      if (!/^\d{6}$/.test(otp)) {
        showBannerAlert('Masukkan kode verifikasi 6 digit yang valid.', 'error');
        return;
      }

      btnVerifyEmailOtp.disabled = true;
      try {
        const res = await apiFetch(ENDPOINTS.profile.verifyEmail, {
          method: 'POST',
          body: { otp }
        });
        if (!res.ok) {
          showBannerAlert((res.data && res.data.message) || 'Kode OTP tidak valid.', 'error');
          return;
        }
        pendingEmailOtpInput.value = '';
        hideBannerAlert();
        applyProfilePayload(res.data);
        showToast('Alamat email berhasil diverifikasi.', 'success');
      } finally {
        btnVerifyEmailOtp.disabled = false;
      }
    });
  }

  if (btnCancelPendingEmail) {
    btnCancelPendingEmail.addEventListener('click', async () => {
      btnCancelPendingEmail.disabled = true;
      try {
        const res = await apiFetch(ENDPOINTS.profile.verifyEmail, { method: 'DELETE' });
        if (res.ok) {
          applyProfilePayload(res.data);
          showToast('Permintaan perubahan email dibatalkan.', 'info');
        }
      } finally {
        btnCancelPendingEmail.disabled = false;
      }
    });
  }

  /* =========================================================================
     5. PROFILE AVATAR UPLOAD & REMOVAL
     ========================================================================= */
  if (btnChangeAvatar && avatarActionMenu) {
    btnChangeAvatar.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = avatarActionMenu.classList.toggle('is-open');
      btnChangeAvatar.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });
  }

  if (btnUploadNewAvatar && avatarFileInput) {
    btnUploadNewAvatar.addEventListener('click', () => {
      avatarActionMenu.classList.remove('is-open');
      btnChangeAvatar.setAttribute('aria-expanded', 'false');
      avatarFileInput.value = '';
      avatarFileInput.click();
    });
  }

  if (avatarFileInput) {
    avatarFileInput.addEventListener('change', async () => {
      const file = avatarFileInput.files && avatarFileInput.files[0];
      if (!file) return;

      const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
      if (!allowedTypes.has(file.type)) {
        showBannerAlert('Hanya file gambar JPEG, PNG, atau WebP yang diperbolehkan.', 'error');
        return;
      }

      if (file.size > 2 * 1024 * 1024) {
        showBannerAlert('Ukuran foto profil maksimal 2 MB.', 'error');
        return;
      }

      hideBannerAlert();
      btnChangeAvatar.disabled = true;

      try {
        const formData = new FormData();
        formData.append('avatar', file);

        const res = await apiFetch(ENDPOINTS.profile.avatar, {
          method: 'POST',
          body: formData
        });

        if (!res.ok) {
          showBannerAlert((res.data && res.data.message) || 'Gagal mengunggah foto profil.', 'error');
          return;
        }

        applyProfilePayload(res.data);
        showToast('Foto profil berhasil diperbarui.', 'success');
      } catch (_err) {
        showBannerAlert('Gagal mengunggah foto profil.', 'error');
      } finally {
        btnChangeAvatar.disabled = false;
      }
    });
  }

  if (btnRemoveAvatar) {
    btnRemoveAvatar.addEventListener('click', async () => {
      avatarActionMenu.classList.remove('is-open');
      btnChangeAvatar.setAttribute('aria-expanded', 'false');
      btnRemoveAvatar.disabled = true;

      try {
        const res = await apiFetch(ENDPOINTS.profile.avatar, { method: 'DELETE' });
        if (!res.ok) {
          showBannerAlert((res.data && res.data.message) || 'Gagal menghapus foto profil.', 'error');
          return;
        }
        applyProfilePayload(res.data);
        showToast('Foto profil berhasil dihapus.', 'info');
      } finally {
        btnRemoveAvatar.disabled = false;
      }
    });
  }

  /* =========================================================================
     6. SECURITY TAB: CHANGE PASSWORD & ACTIVE SESSIONS
     ========================================================================= */
  const EYE_OPEN_SVG =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
    '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
  const EYE_CLOSED_SVG =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
    '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"></path>' +
    '<line x1="1" y1="1" x2="23" y2="23"></line></svg>';

  document.querySelectorAll('.profile-pwd-toggle').forEach((btn) => {
    btn.innerHTML = EYE_OPEN_SVG;
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.target);
      if (!target) return;
      const show = target.type === 'password';
      target.type = show ? 'text' : 'password';
      btn.innerHTML = show ? EYE_CLOSED_SVG : EYE_OPEN_SVG;
    });
  });

  function updatePasswordChecklist() {
    const newVal = inputNewPassword.value || '';
    const confirmVal = inputConfirmNewPassword.value || '';

    chkLen.classList.toggle('is-valid', newVal.length >= 12);
    chkUpperLowerDigit.classList.toggle(
      'is-valid',
      /[a-z]/.test(newVal) && /[A-Z]/.test(newVal) && /\d/.test(newVal)
    );
    chkMatch.classList.toggle('is-valid', newVal.length > 0 && newVal === confirmVal);
  }

  if (inputNewPassword) inputNewPassword.addEventListener('input', updatePasswordChecklist);
  if (inputConfirmNewPassword) inputConfirmNewPassword.addEventListener('input', updatePasswordChecklist);

  if (changePasswordForm) {
    changePasswordForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      errChangePassword.classList.remove('is-visible');
      hideBannerAlert();

      const currentPassword = inputCurrentPassword.value;
      const newPassword = inputNewPassword.value;
      const confirmPassword = inputConfirmNewPassword.value;

      if (!currentPassword || !newPassword || !confirmPassword) {
        errChangePassword.textContent = 'Semua field password wajib diisi.';
        errChangePassword.classList.add('is-visible');
        return;
      }

      if (newPassword !== confirmPassword) {
        errChangePassword.textContent = 'Konfirmasi password baru tidak cocok.';
        errChangePassword.classList.add('is-visible');
        return;
      }

      btnSubmitPassword.disabled = true;
      btnSubmitPassword.textContent = 'Memproses...';

      try {
        const res = await apiFetch(ENDPOINTS.profile.changePassword, {
          method: 'POST',
          body: { currentPassword, newPassword, confirmPassword }
        });

        if (!res.ok) {
          const msg = (res.data && res.data.message) || 'Gagal mengganti password.';
          errChangePassword.textContent = msg;
          errChangePassword.classList.add('is-visible');
          return;
        }

        changePasswordForm.reset();
        updatePasswordChecklist();
        showToast('Password berhasil diperbarui. Mengalihkan ke halaman login...', 'success');

        const targetUrl = resolveRedirect(
          (res.data && res.data.redirect) || 'index.html?passwordChanged=1',
          'index.html?passwordChanged=1'
        );
        setTimeout(() => {
          window.location.replace(targetUrl);
        }, 900);
      } catch (_err) {
        errChangePassword.textContent = 'Terjadi kesalahan koneksi saat mengganti password.';
        errChangePassword.classList.add('is-visible');
      } finally {
        btnSubmitPassword.disabled = false;
        btnSubmitPassword.textContent = 'Simpan Password Baru';
      }
    });
  }

  async function loadActiveSessions() {
    if (!sessionsList) return;
    sessionsList.innerHTML = '<div class="empty-state-box">Memuat daftar sesi aktif...</div>';

    try {
      const res = await apiFetch(ENDPOINTS.profile.sessions, { method: 'GET' });
      if (!res.ok || !res.data || !Array.isArray(res.data.sessions)) {
        sessionsList.innerHTML = '<div class="empty-state-box">Gagal memuat sesi aktif.</div>';
        return;
      }

      const sessions = res.data.sessions;
      if (sessions.length === 0) {
        sessionsList.innerHTML = '<div class="empty-state-box">Tidak ada sesi aktif tercatat.</div>';
        return;
      }

      sessionsList.innerHTML = '';
      sessions.forEach((sess) => {
        const card = document.createElement('div');
        card.className = `session-item-card${sess.isCurrent ? ' is-current' : ''}`;

        const deviceTitle = sess.device || 'Perangkat tidak diketahui';
        const ipText = sess.ipAddress ? `IP: ${escapeHtml(sess.ipAddress)}` : 'IP tidak tercatat';
        const loginText = sess.loginAt
          ? `Login: ${escapeHtml(apiConfig.formatDateByPreference(sess.loginAt, { includeTime: true }))}`
          : 'Login: Belum tersedia';
        const activeText = sess.lastActiveAt
          ? `Aktif: ${escapeHtml(apiConfig.formatDateByPreference(sess.lastActiveAt, { includeTime: true }))}`
          : '';

        const currentBadge = sess.isCurrent
          ? '<span class="account-pill is-green">Sesi Saat Ini</span>'
          : '';

        const revokeBtnHtml = !sess.isCurrent
          ? `<button type="button" class="btn-danger-outline btn-revoke-session" data-session-id="${escapeHtml(sess.id)}">Akhiri Sesi</button>`
          : '';

        card.innerHTML = `
          <div class="session-item-left">
            <div class="session-device-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect>
                <line x1="8" y1="21" x2="16" y2="21"></line>
                <line x1="12" y1="17" x2="12" y2="21"></line>
              </svg>
            </div>
            <div>
              <div class="session-device-title">${escapeHtml(deviceTitle)} ${currentBadge}</div>
              <div class="session-meta-text">${ipText} &bull; ${loginText}${activeText ? ` &bull; ${activeText}` : ''}</div>
            </div>
          </div>
          <div>${revokeBtnHtml}</div>
        `;
        sessionsList.appendChild(card);
      });

      sessionsList.querySelectorAll('.btn-revoke-session').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const sid = btn.dataset.sessionId;
          btn.disabled = true;
          btn.textContent = 'Mengakhiri...';
          try {
            const resRevoke = await apiFetch(ENDPOINTS.profile.sessionById(sid), { method: 'DELETE' });
            if (resRevoke.ok) {
              showToast('Sesi perangkat lain berhasil diakhiri.', 'success');
              loadActiveSessions();
            } else {
              showBannerAlert((resRevoke.data && resRevoke.data.message) || 'Gagal mengakhiri sesi.', 'error');
              btn.disabled = false;
              btn.textContent = 'Akhiri Sesi';
            }
          } catch (_err) {
            btn.disabled = false;
            btn.textContent = 'Akhiri Sesi';
          }
        });
      });
    } catch (_err) {
      sessionsList.innerHTML = '<div class="empty-state-box">Terjadi kesalahan saat memuat sesi aktif.</div>';
    }
  }

  if (btnRefreshSessions) {
    btnRefreshSessions.addEventListener('click', loadActiveSessions);
  }

  /* =========================================================================
     7. AKTIVITAS SAYA TAB (OWN AUDIT TRAIL, FILTERS & PAGINATION)
     ========================================================================= */
  function statusBadgeClass(status) {
    const clean = String(status || '').toLowerCase();
    if (clean === 'berhasil') return 'is-green';
    if (clean === 'gagal') return 'is-red';
    if (clean === 'menunggu') return 'is-amber';
    return 'is-blue';
  }

  async function loadActivities(targetPage = state.activitiesPage) {
    if (!activitiesTableBody) return;
    state.activitiesPage = Math.max(1, targetPage);

    const params = new URLSearchParams();
    params.set('page', String(state.activitiesPage));
    params.set('limit', String(state.activitiesLimit || 10));

    const typeVal = filterActivityType ? filterActivityType.value : 'all';
    const startVal = filterActivityStart ? filterActivityStart.value : '';
    const endVal = filterActivityEnd ? filterActivityEnd.value : '';

    if (typeVal && typeVal !== 'all') params.set('type', typeVal);
    if (startVal) params.set('startDate', startVal);
    if (endVal) params.set('endDate', endVal);

    activitiesTableBody.innerHTML =
      '<tr><td colspan="5" class="empty-state-box">Memuat riwayat aktivitas...</td></tr>';

    try {
      const res = await apiFetch(`${ENDPOINTS.profile.activities}?${params.toString()}`, {
        method: 'GET'
      });

      if (!res.ok || !res.data) {
        const errMsg = (res.data && res.data.message) || 'Gagal memuat riwayat aktivitas.';
        activitiesTableBody.innerHTML = `<tr><td colspan="5" class="empty-state-box">${escapeHtml(errMsg)}</td></tr>`;
        return;
      }

      const items = Array.isArray(res.data.activities) ? res.data.activities : [];
      const pag = res.data.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 };

      if (items.length === 0) {
        activitiesTableBody.innerHTML =
          '<tr><td colspan="5" class="empty-state-box">Belum ada aktivitas yang cocok dengan filter ini.</td></tr>';
        activitiesPaginationSummary.textContent = 'Menampilkan 0 aktivitas';
        activitiesPaginationControls.innerHTML = '';
        return;
      }

      activitiesTableBody.innerHTML = items
        .map((act) => {
          const dt = apiConfig.formatDateByPreference(act.created_at, { includeTime: true });
          const deviceIp = [act.device, act.ip_address].filter(Boolean).join(' • ') || 'Belum tersedia';
          const pillCls = statusBadgeClass(act.status);
          return `
            <tr>
              <td>${escapeHtml(dt)}</td>
              <td><strong>${escapeHtml(act.activity_type)}</strong></td>
              <td>${escapeHtml(act.description)}</td>
              <td>${escapeHtml(deviceIp)}</td>
              <td><span class="account-pill ${pillCls}">${escapeHtml(act.status)}</span></td>
            </tr>
          `;
        })
        .join('');

      const startIdx = (pag.page - 1) * pag.limit + 1;
      const endIdx = Math.min(pag.total, pag.page * pag.limit);
      activitiesPaginationSummary.textContent = `Menampilkan ${startIdx}–${endIdx} dari ${pag.total} aktivitas`;

      renderActivitiesPagination(pag);
    } catch (_err) {
      activitiesTableBody.innerHTML =
        '<tr><td colspan="5" class="empty-state-box">Terjadi kesalahan koneksi saat memuat aktivitas.</td></tr>';
    }
  }

  function renderActivitiesPagination(pag) {
    if (!activitiesPaginationControls) return;
    activitiesPaginationControls.innerHTML = '';

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'page-btn';
    prevBtn.textContent = '‹';
    prevBtn.disabled = pag.page <= 1;
    prevBtn.addEventListener('click', () => loadActivities(pag.page - 1));
    activitiesPaginationControls.appendChild(prevBtn);

    const startP = Math.max(1, pag.page - 2);
    const endP = Math.min(pag.totalPages, startP + 4);
    for (let p = startP; p <= endP; p++) {
      const pBtn = document.createElement('button');
      pBtn.type = 'button';
      pBtn.className = `page-btn${p === pag.page ? ' is-active' : ''}`;
      pBtn.textContent = String(p);
      pBtn.addEventListener('click', () => loadActivities(p));
      activitiesPaginationControls.appendChild(pBtn);
    }

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'page-btn';
    nextBtn.textContent = '›';
    nextBtn.disabled = pag.page >= pag.totalPages;
    nextBtn.addEventListener('click', () => loadActivities(pag.page + 1));
    activitiesPaginationControls.appendChild(nextBtn);
  }

  [filterActivityType, filterActivityStart, filterActivityEnd].forEach((el) => {
    if (el) {
      el.addEventListener('change', () => loadActivities(1));
    }
  });

  if (btnResetActivityFilter) {
    btnResetActivityFilter.addEventListener('click', () => {
      if (filterActivityType) filterActivityType.value = 'all';
      if (filterActivityStart) filterActivityStart.value = '';
      if (filterActivityEnd) filterActivityEnd.value = '';
      loadActivities(1);
    });
  }

  /* =========================================================================
     8. PREFERENSI TAB (PERSISTED REAL SETTINGS)
     ========================================================================= */
  if (preferencesForm) {
    preferencesForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideBannerAlert();

      const body = {
        date_format: prefDateFormat ? prefDateFormat.value : 'DD_MMM_YYYY',
        rows_per_page: prefRowsPerPage ? Number(prefRowsPerPage.value) : 10,
        in_app_notifications: prefInAppNotifications ? prefInAppNotifications.checked : true
      };

      btnSavePreferences.disabled = true;
      btnSavePreferences.textContent = 'Menyimpan...';

      try {
        const res = await apiFetch(ENDPOINTS.profile.preferences, {
          method: 'PATCH',
          body
        });

        if (!res.ok || !res.data || !res.data.preferences) {
          showBannerAlert((res.data && res.data.message) || 'Gagal menyimpan preferensi.', 'error');
          return;
        }

        state.preferences = res.data.preferences;
        state.activitiesLimit = Number(res.data.preferences.rows_per_page) || 10;

        if (state.profile) {
          applyProfilePayload({
            user: state.profile,
            preferences: res.data.preferences,
            capabilities: state.capabilities
          });
        }
        showToast('Preferensi berhasil disimpan dan diterapkan.', 'success');
      } catch (_err) {
        showBannerAlert('Gagal terhubung ke server saat menyimpan preferensi.', 'error');
      } finally {
        btnSavePreferences.disabled = false;
        btnSavePreferences.textContent = 'Simpan Preferensi';
      }
    });
  }

  loadProfileInitial();
});

