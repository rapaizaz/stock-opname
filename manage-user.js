/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - MANAGE USER FRONTEND CONTROLLER
 * Admin-only User Management wired to /api/users with CSRF protection,
 * live stats, search/filters, pagination, Add/Edit modal, and status toggle.
 * =============================================================================
 */

document.addEventListener('DOMContentLoaded', () => {
  'use strict';

  const DEV_STATIC_PORTS = ['5500', '5501', '5502', '8080', '5173'];
  const API_HOST = window.location.hostname === 'localhost' ? 'localhost' : '127.0.0.1';
  const API_BASE =
    window.location.protocol.startsWith('http') &&
    !DEV_STATIC_PORTS.includes(window.location.port)
      ? `${window.location.origin}/api`
      : `http://${API_HOST}:3000/api`;

  const EYE_OPEN_SVG =
    '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle>';
  const EYE_CLOSED_SVG =
    '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line>';

  // Layout & Header Elements
  const appLayout = document.getElementById('appLayout');
  const sidebarDrawer = document.getElementById('sidebarDrawer');
  const hamburgerBtn = document.getElementById('hamburgerBtn');
  const sidebarCloseBtn = document.getElementById('sidebarCloseBtn');
  const sidebarOverlay = document.getElementById('sidebarOverlay');
  const navManageUserItem = document.getElementById('navManageUserItem');

  const notificationBtn = document.getElementById('notificationBtn');
  const notificationDropdown = document.getElementById('notificationDropdown');
  const userProfileBtn = document.getElementById('userProfileBtn');
  const userDropdown = document.getElementById('userDropdown');
  const logoutBtn = document.getElementById('logoutBtn');

  const navUserName = document.getElementById('navUserName');
  const navUserRole = document.getElementById('navUserRole');
  const dropdownUserFullname = document.getElementById('dropdownUserFullname');
  const dropdownUserEmail = document.getElementById('dropdownUserEmail');

  // Stat Elements
  const statTotalUsers = document.getElementById('statTotalUsers');
  const statActiveUsers = document.getElementById('statActiveUsers');
  const statInactiveUsers = document.getElementById('statInactiveUsers');
  const statTotalRoles = document.getElementById('statTotalRoles');

  // Toolbar & Table Elements
  const userSearchInput = document.getElementById('userSearchInput');
  const filterRoleSelect = document.getElementById('filterRoleSelect');
  const filterStatusSelect = document.getElementById('filterStatusSelect');
  const btnAddUser = document.getElementById('btnAddUser');
  const manageUserTableBody = document.getElementById('manageUserTableBody');
  const muPaginationInfo = document.getElementById('muPaginationInfo');
  const muPaginationControls = document.getElementById('muPaginationControls');

  // User Form Modal Elements
  const userModalBackdrop = document.getElementById('userModalBackdrop');
  const userModalTitle = document.getElementById('userModalTitle');
  const userModalCloseBtn = document.getElementById('userModalCloseBtn');
  const userModalCancelBtn = document.getElementById('userModalCancelBtn');
  const userModalSubmitBtn = document.getElementById('userModalSubmitBtn');
  const userModalSubmitText = document.getElementById('userModalSubmitText');
  const userForm = document.getElementById('userForm');
  const userFormAlert = document.getElementById('userFormAlert');

  const editUserId = document.getElementById('editUserId');
  const userNamaInput = document.getElementById('userNamaInput');
  const userUsernameInput = document.getElementById('userUsernameInput');
  const userEmailInput = document.getElementById('userEmailInput');
  const userRoleSelect = document.getElementById('userRoleSelect');
  const userAreaSelect = document.getElementById('userAreaSelect');
  const areaReqStar = document.getElementById('areaReqStar');
  const areaFieldHint = document.getElementById('areaFieldHint');
  const userTempPasswordInput = document.getElementById('userTempPasswordInput');
  const userConfirmPasswordInput = document.getElementById('userConfirmPasswordInput');
  const tempPwdLabel = document.getElementById('tempPwdLabel');
  const tempPwdHint = document.getElementById('tempPwdHint');
  const confirmPwdLabel = document.getElementById('confirmPwdLabel');
  const toggleTempPwdBtn = document.getElementById('toggleTempPwdBtn');
  const toggleConfirmPwdBtn = document.getElementById('toggleConfirmPwdBtn');
  const userStatusToggle = document.getElementById('userStatusToggle');
  const userStatusText = document.getElementById('userStatusText');

  // Status Toggle Confirmation Modal
  const statusModalBackdrop = document.getElementById('statusModalBackdrop');
  const statusModalTitle = document.getElementById('statusModalTitle');
  const statusModalMessage = document.getElementById('statusModalMessage');
  const statusModalCloseBtn = document.getElementById('statusModalCloseBtn');
  const statusModalCancelBtn = document.getElementById('statusModalCancelBtn');
  const statusModalConfirmBtn = document.getElementById('statusModalConfirmBtn');

  const toastContainer = document.getElementById('toastContainer');

  // Application State
  let currentUser = null;
  let csrfToken = null;
  let currentPage = 1;
  const pageLimit = 10;
  let usersList = [];
  let searchDebounceTimer = null;
  let isSubmittingForm = false;
  let pendingStatusTarget = null;
  let isTogglingStatus = false;

  /* =========================================================================
     1. TOAST NOTIFICATIONS
     ========================================================================= */
  function showToast(message, type = 'success') {
    if (!toastContainer) return;
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    toastContainer.appendChild(toast);

    setTimeout(() => {
      toast.remove();
    }, 4000);
  }

  /* =========================================================================
     2. AUTHENTICATION, ADMIN RBAC & CSRF TOKEN INITIALIZATION
     ========================================================================= */
  async function initSessionAndBoot() {
    try {
      const response = await fetch(`${API_BASE}/auth/me`, {
        method: 'GET',
        credentials: 'include'
      });

      if (!response.ok) {
        window.location.replace('index.html');
        return;
      }

      const data = await response.json();
      if (!data.authenticated || !data.user) {
        window.location.replace('index.html');
        return;
      }

      if (data.user.must_change_password) {
        window.location.replace('change-password.html');
        return;
      }

      const roleLower = String(data.user.role || '').toLowerCase();
      if (roleLower !== 'admin') {
        window.location.replace('dashboard.html');
        return;
      }

      currentUser = data.user;
      csrfToken = data.csrfToken || null;

      applyHeaderUserProfile(currentUser);
      if (navManageUserItem) {
        navManageUserItem.style.display = 'block';
      }

      await fetchUsers();
    } catch (_err) {
      showToast('Gagal memuat sesi pengguna. Periksa koneksi server backend.', 'error');
    }
  }

  function applyHeaderUserProfile(user) {
    const displayName = user.name || user.username || 'Admin';
    const roleCap = user.role
      ? user.role.charAt(0).toUpperCase() + user.role.slice(1)
      : 'Admin';
    const email = user.email || '';

    if (navUserName) navUserName.textContent = displayName;
    if (navUserRole) navUserRole.textContent = roleCap;
    if (dropdownUserFullname) dropdownUserFullname.textContent = displayName;
    if (dropdownUserEmail) dropdownUserEmail.textContent = email;
  }

  async function ensureCsrfToken() {
    if (csrfToken) return csrfToken;
    const res = await fetch(`${API_BASE}/auth/csrf-token`, {
      method: 'GET',
      credentials: 'include'
    });
    if (res.ok) {
      const data = await res.json();
      csrfToken = data.csrfToken || null;
    }
    return csrfToken;
  }

  /* =========================================================================
     3. FETCH & RENDER USERS LIST + STATS + PAGINATION
     ========================================================================= */
  async function fetchUsers() {
    const searchVal = userSearchInput ? userSearchInput.value.trim() : '';
    const roleVal = filterRoleSelect ? filterRoleSelect.value : 'all';
    const statusVal = filterStatusSelect ? filterStatusSelect.value : 'all';

    const params = new URLSearchParams({
      page: String(currentPage),
      limit: String(pageLimit)
    });

    if (searchVal) params.set('search', searchVal);
    if (roleVal && roleVal !== 'all') params.set('role', roleVal);
    if (statusVal && statusVal !== 'all') params.set('status', statusVal);

    try {
      const response = await fetch(`${API_BASE}/users?${params.toString()}`, {
        method: 'GET',
        credentials: 'include'
      });

      const data = await response.json().catch(() => ({}));

      if (response.status === 401) {
        window.location.replace('index.html');
        return;
      }

      if (response.status === 403) {
        if (data.code === 'PASSWORD_CHANGE_REQUIRED') {
          window.location.replace('change-password.html');
          return;
        }
        window.location.replace('dashboard.html');
        return;
      }

      if (!response.ok || !data.success) {
        renderEmptyTable(data.message || 'Gagal memuat daftar pengguna.');
        return;
      }

      usersList = Array.isArray(data.users) ? data.users : [];
      renderStats(data.stats || {});
      renderUsersTable(usersList, data.pagination || { page: 1, limit: pageLimit, total: 0, totalPages: 1 });
      renderPagination(data.pagination || { page: 1, limit: pageLimit, total: 0, totalPages: 1 });
    } catch (_err) {
      renderEmptyTable('Tidak dapat terhubung ke server untuk memuat data pengguna.');
    }
  }

  function renderStats(stats) {
    if (statTotalUsers) statTotalUsers.textContent = String(stats.totalUsers ?? 0);
    if (statActiveUsers) statActiveUsers.textContent = String(stats.activeUsers ?? 0);
    if (statInactiveUsers) statInactiveUsers.textContent = String(stats.inactiveUsers ?? 0);
    if (statTotalRoles) statTotalRoles.textContent = String(stats.totalRoles ?? 3);
  }

  function renderEmptyTable(message) {
    if (!manageUserTableBody) return;
    manageUserTableBody.textContent = '';
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 8;
    td.className = 'mu-table-empty';
    td.textContent = message;
    tr.appendChild(td);
    manageUserTableBody.appendChild(tr);
  }

  function formatRoleLabel(role) {
    const r = String(role || '').toLowerCase();
    if (r === 'admin') return 'Admin';
    if (r === 'operator') return 'Operator';
    if (r === 'pimpinan') return 'Pimpinan';
    return r ? r.charAt(0).toUpperCase() + r.slice(1) : '-';
  }

  function renderUsersTable(users, pagination) {
    if (!manageUserTableBody) return;
    manageUserTableBody.textContent = '';

    if (!users || users.length === 0) {
      renderEmptyTable('Tidak ada pengguna yang sesuai dengan kriteria pencarian atau filter.');
      return;
    }

    const startIndex = ((pagination.page || 1) - 1) * (pagination.limit || pageLimit);

    users.forEach((user, idx) => {
      const tr = document.createElement('tr');

      // 1. No
      const tdNo = document.createElement('td');
      tdNo.className = 'col-no';
      tdNo.textContent = String(startIndex + idx + 1);
      tr.appendChild(tdNo);

      // 2. Nama Lengkap
      const tdName = document.createElement('td');
      tdName.className = 'col-name';
      tdName.textContent = user.name || '-';
      if (user.must_change_password) {
        const tempTag = document.createElement('span');
        tempTag.className = 'mu-temp-flag';
        tempTag.title = 'Pengguna belum mengganti password sementara';
        tempTag.textContent = 'Pwd Sementara';
        tdName.appendChild(tempTag);
      }
      tr.appendChild(tdName);

      // 3. Username
      const tdUsername = document.createElement('td');
      tdUsername.textContent = user.username || '-';
      tr.appendChild(tdUsername);

      // 4. Email
      const tdEmail = document.createElement('td');
      tdEmail.textContent = user.email || '-';
      tr.appendChild(tdEmail);

      // 5. Role Badge
      const tdRole = document.createElement('td');
      tdRole.className = 'col-role';
      const roleLower = String(user.role || 'user').toLowerCase();
      const roleBadge = document.createElement('span');
      roleBadge.className = `mu-badge mu-badge-role-${roleLower}`;
      roleBadge.textContent = formatRoleLabel(roleLower);
      tdRole.appendChild(roleBadge);
      tr.appendChild(tdRole);

      // 6. Area / Gudang
      const tdArea = document.createElement('td');
      tdArea.textContent = user.area_gudang ? user.area_gudang : '-';
      tr.appendChild(tdArea);

      // 7. Status Badge
      const tdStatus = document.createElement('td');
      tdStatus.className = 'col-status';
      const statusBadge = document.createElement('span');
      statusBadge.className = user.is_active
        ? 'mu-badge mu-badge-status-active'
        : 'mu-badge mu-badge-status-inactive';
      statusBadge.textContent = user.is_active ? 'Aktif' : 'Nonaktif';
      tdStatus.appendChild(statusBadge);
      tr.appendChild(tdStatus);

      // 8. Aksi Buttons
      const tdAksi = document.createElement('td');
      tdAksi.className = 'col-aksi';
      const aksiGroup = document.createElement('div');
      aksiGroup.className = 'mu-aksi-group';

      const btnEdit = document.createElement('button');
      btnEdit.type = 'button';
      btnEdit.className = 'mu-btn-row-edit';
      btnEdit.setAttribute('data-action', 'edit');
      btnEdit.setAttribute('data-user-id', String(user.id));
      btnEdit.innerHTML =
        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>';
      const editText = document.createElement('span');
      editText.textContent = 'Edit';
      btnEdit.appendChild(editText);
      btnEdit.addEventListener('click', () => openEditUserModal(user));
      aksiGroup.appendChild(btnEdit);

      const isSelf = currentUser && Number(user.id) === Number(currentUser.id);
      const btnStatus = document.createElement('button');
      btnStatus.type = 'button';
      btnStatus.className = user.is_active ? 'mu-btn-row-deactivate' : 'mu-btn-row-activate';
      btnStatus.setAttribute('data-action', user.is_active ? 'deactivate' : 'activate');
      btnStatus.setAttribute('data-user-id', String(user.id));
      if (isSelf && user.is_active) {
        btnStatus.disabled = true;
        btnStatus.title = 'Tidak dapat menonaktifkan akun Anda sendiri yang sedang login';
      }
      btnStatus.innerHTML =
        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"></path><line x1="12" y1="2" x2="12" y2="12"></line></svg>';
      const statusBtnText = document.createElement('span');
      statusBtnText.textContent = user.is_active ? 'Nonaktifkan' : 'Aktifkan';
      btnStatus.appendChild(statusBtnText);
      btnStatus.addEventListener('click', () => openStatusConfirmModal(user));
      aksiGroup.appendChild(btnStatus);

      tdAksi.appendChild(aksiGroup);
      tr.appendChild(tdAksi);

      manageUserTableBody.appendChild(tr);
    });
  }

  function renderPagination(pagination) {
    const total = Number(pagination.total || 0);
    const page = Number(pagination.page || 1);
    const limit = Number(pagination.limit || pageLimit);
    const totalPages = Math.max(Number(pagination.totalPages || 1), 1);

    if (muPaginationInfo) {
      if (total === 0) {
        muPaginationInfo.textContent = 'Menampilkan 0 data';
      } else {
        const startItem = (page - 1) * limit + 1;
        const endItem = Math.min(page * limit, total);
        muPaginationInfo.textContent = `Menampilkan ${startItem} – ${endItem} dari ${total} data`;
      }
    }

    if (!muPaginationControls) return;
    muPaginationControls.textContent = '';

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'mu-page-btn';
    prevBtn.setAttribute('aria-label', 'Halaman sebelumnya');
    prevBtn.textContent = '<';
    prevBtn.disabled = page <= 1;
    prevBtn.addEventListener('click', () => {
      if (currentPage > 1) {
        currentPage -= 1;
        fetchUsers();
      }
    });
    muPaginationControls.appendChild(prevBtn);

    for (let p = 1; p <= totalPages; p += 1) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mu-page-btn${p === page ? ' active' : ''}`;
      btn.textContent = String(p);
      btn.addEventListener('click', () => {
        if (currentPage !== p) {
          currentPage = p;
          fetchUsers();
        }
      });
      muPaginationControls.appendChild(btn);
    }

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'mu-page-btn';
    nextBtn.setAttribute('aria-label', 'Halaman berikutnya');
    nextBtn.textContent = '>';
    nextBtn.disabled = page >= totalPages;
    nextBtn.addEventListener('click', () => {
      if (currentPage < totalPages) {
        currentPage += 1;
        fetchUsers();
      }
    });
    muPaginationControls.appendChild(nextBtn);
  }

  /* =========================================================================
     4. ADD / EDIT USER MODAL LOGIC
     ========================================================================= */
  function showFormAlert(message) {
    if (!userFormAlert) return;
    userFormAlert.textContent = message;
    userFormAlert.classList.add('visible');
  }

  function clearFormAlert() {
    if (!userFormAlert) return;
    userFormAlert.textContent = '';
    userFormAlert.classList.remove('visible');
  }

  function syncAreaFieldRequirement() {
    const roleVal = userRoleSelect ? userRoleSelect.value.toLowerCase() : 'operator';
    const isOperator = roleVal === 'operator';
    if (areaReqStar) {
      areaReqStar.style.display = isOperator ? 'inline' : 'none';
    }
    if (areaFieldHint) {
      areaFieldHint.textContent = isOperator
        ? 'Wajib diisi untuk role Operator.'
        : 'Opsional untuk role Admin dan Pimpinan.';
    }
  }

  function resetPasswordFieldsVisibility() {
    [
      { input: userTempPasswordInput, btn: toggleTempPwdBtn },
      { input: userConfirmPasswordInput, btn: toggleConfirmPwdBtn }
    ].forEach(({ input, btn }) => {
      if (input) input.type = 'password';
      if (btn) {
        const svg = btn.querySelector('svg');
        if (svg) svg.innerHTML = EYE_OPEN_SVG;
      }
    });
  }

  function openAddUserModal() {
    if (!userForm || !userModalBackdrop) return;
    clearFormAlert();
    userForm.reset();
    if (editUserId) editUserId.value = '';
    if (userModalTitle) userModalTitle.textContent = 'Tambah Pengguna';
    if (userModalSubmitText) userModalSubmitText.textContent = 'Simpan Pengguna';
    if (userRoleSelect) userRoleSelect.value = 'operator';
    if (userAreaSelect) userAreaSelect.value = '';
    if (userStatusToggle) {
      userStatusToggle.checked = true;
      userStatusToggle.disabled = false;
    }
    if (userStatusText) userStatusText.textContent = 'Aktif';

    if (tempPwdLabel) tempPwdLabel.innerHTML = 'Password Sementara <span class="req-star">*</span>';
    if (confirmPwdLabel) confirmPwdLabel.innerHTML = 'Konfirmasi Password <span class="req-star">*</span>';
    if (tempPwdHint) {
      tempPwdHint.textContent = 'Minimal 12 karakter (huruf besar, huruf kecil, dan angka).';
    }

    syncAreaFieldRequirement();
    resetPasswordFieldsVisibility();

    userModalBackdrop.classList.add('active');
    userModalBackdrop.setAttribute('aria-hidden', 'false');
    if (userNamaInput) userNamaInput.focus();
  }

  function openEditUserModal(user) {
    if (!userForm || !userModalBackdrop) return;
    clearFormAlert();
    userForm.reset();

    if (editUserId) editUserId.value = String(user.id);
    if (userModalTitle) userModalTitle.textContent = 'Edit Pengguna';
    if (userModalSubmitText) userModalSubmitText.textContent = 'Simpan Perubahan';

    if (userNamaInput) userNamaInput.value = user.name || '';
    if (userUsernameInput) userUsernameInput.value = user.username || '';
    if (userEmailInput) userEmailInput.value = user.email || '';

    const normalizedRole = ['admin', 'operator', 'pimpinan'].includes(String(user.role).toLowerCase())
      ? String(user.role).toLowerCase()
      : 'operator';
    if (userRoleSelect) userRoleSelect.value = normalizedRole;

    if (userAreaSelect) {
      const areaVal = user.area_gudang || '';
      const hasOption = Array.from(userAreaSelect.options).some((opt) => opt.value === areaVal);
      if (areaVal && !hasOption) {
        const extraOpt = document.createElement('option');
        extraOpt.value = areaVal;
        extraOpt.textContent = areaVal;
        userAreaSelect.appendChild(extraOpt);
      }
      userAreaSelect.value = areaVal;
    }

    const isSelf = currentUser && Number(user.id) === Number(currentUser.id);
    if (userStatusToggle) {
      userStatusToggle.checked = Boolean(user.is_active);
      userStatusToggle.disabled = Boolean(isSelf);
    }
    if (userStatusText) {
      userStatusText.textContent = user.is_active ? 'Aktif' : 'Nonaktif';
    }

    if (tempPwdLabel) tempPwdLabel.textContent = 'Reset Password Sementara';
    if (confirmPwdLabel) confirmPwdLabel.textContent = 'Konfirmasi Reset Password';
    if (tempPwdHint) {
      tempPwdHint.textContent =
        'Kosongkan jika tidak ingin mereset password sementara pengguna.';
    }

    syncAreaFieldRequirement();
    resetPasswordFieldsVisibility();

    userModalBackdrop.classList.add('active');
    userModalBackdrop.setAttribute('aria-hidden', 'false');
    if (userNamaInput) userNamaInput.focus();
  }

  function closeUserModal() {
    if (!userModalBackdrop) return;
    userModalBackdrop.classList.remove('active');
    userModalBackdrop.setAttribute('aria-hidden', 'true');
  }

  function toggleInputEye(input, btn) {
    if (!input || !btn) return;
    const willShow = input.type === 'password';
    input.type = willShow ? 'text' : 'password';
    const svg = btn.querySelector('svg');
    if (svg) svg.innerHTML = willShow ? EYE_CLOSED_SVG : EYE_OPEN_SVG;
  }

  async function handleUserFormSubmit(e) {
    e.preventDefault();
    if (isSubmittingForm) return;
    clearFormAlert();

    const targetId = editUserId ? editUserId.value.trim() : '';
    const isEdit = Boolean(targetId);

    const name = userNamaInput ? userNamaInput.value.trim() : '';
    const username = userUsernameInput ? userUsernameInput.value.trim() : '';
    const email = userEmailInput ? userEmailInput.value.trim() : '';
    const role = userRoleSelect ? userRoleSelect.value.trim().toLowerCase() : 'operator';
    const areaGudang = userAreaSelect ? userAreaSelect.value.trim() : '';
    const temporaryPassword = userTempPasswordInput ? userTempPasswordInput.value : '';
    const confirmPassword = userConfirmPasswordInput ? userConfirmPasswordInput.value : '';
    const isActive = userStatusToggle ? userStatusToggle.checked : true;

    if (name.length < 2) {
      showFormAlert('Nama lengkap wajib diisi minimal 2 karakter.');
      return;
    }
    if (!/^[a-zA-Z0-9._-]{3,50}$/.test(username)) {
      showFormAlert('Username harus 3–50 karakter (huruf, angka, titik, underscore, atau hubung).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showFormAlert('Format alamat email tidak valid.');
      return;
    }
    if (role === 'operator' && !areaGudang) {
      showFormAlert('Area / Gudang wajib dipilih untuk role Operator.');
      return;
    }

    if (!isEdit || temporaryPassword.length > 0 || confirmPassword.length > 0) {
      if (temporaryPassword.length < 12) {
        showFormAlert('Password sementara minimal harus 12 karakter.');
        return;
      }
      if (!/[a-z]/.test(temporaryPassword) || !/[A-Z]/.test(temporaryPassword) || !/\d/.test(temporaryPassword)) {
        showFormAlert('Password sementara wajib mengandung huruf besar, huruf kecil, dan angka.');
        return;
      }
      if (temporaryPassword !== confirmPassword) {
        showFormAlert('Konfirmasi password tidak cocok dengan password sementara.');
        return;
      }
    }

    const payload = {
      name,
      username,
      email,
      role,
      area_gudang: role === 'operator' ? areaGudang : null,
      is_active: isActive
    };

    if (!isEdit || temporaryPassword.length > 0) {
      payload.temporaryPassword = temporaryPassword;
      payload.confirmPassword = confirmPassword;
    }

    isSubmittingForm = true;
    if (userModalSubmitBtn) userModalSubmitBtn.disabled = true;

    try {
      const token = await ensureCsrfToken();
      const url = isEdit ? `${API_BASE}/users/${targetId}` : `${API_BASE}/users`;
      const method = isEdit ? 'PATCH' : 'POST';

      const response = await fetch(url, {
        method,
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'X-CSRF-Token': token } : {})
        },
        body: JSON.stringify(payload)
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok || !data.success) {
        showFormAlert(data.message || 'Gagal menyimpan data pengguna.');
        return;
      }

      closeUserModal();
      showToast(
        isEdit
          ? `Data pengguna "${data.user.name}" berhasil diperbarui.`
          : `Pengguna "${data.user.name}" (@${data.user.username}) dibuat dengan Wajib Ganti Password. Berikan kredensial sementara secara langsung via jalur aman.`,
        'success'
      );
      await fetchUsers();
    } catch (_err) {
      showFormAlert('Terjadi kesalahan koneksi ke server.');
    } finally {
      isSubmittingForm = false;
      if (userModalSubmitBtn) userModalSubmitBtn.disabled = false;
    }
  }

  /* =========================================================================
     5. STATUS TOGGLE CONFIRMATION MODAL
     ========================================================================= */
  function openStatusConfirmModal(user) {
    if (!statusModalBackdrop || !user) return;
    pendingStatusTarget = user;
    const willDeactivate = Boolean(user.is_active);

    if (statusModalTitle) {
      statusModalTitle.textContent = willDeactivate ? 'Nonaktifkan Pengguna' : 'Aktifkan Pengguna';
    }
    if (statusModalMessage) {
      statusModalMessage.textContent = willDeactivate
        ? `Apakah Anda yakin ingin menonaktifkan akun "${user.name}" (@${user.username})? Pengguna tidak akan bisa login dan seluruh sesi aktifnya akan segera diakhiri.`
        : `Apakah Anda yakin ingin mengaktifkan kembali akun "${user.name}" (@${user.username})?`;
    }
    if (statusModalConfirmBtn) {
      statusModalConfirmBtn.textContent = willDeactivate ? 'Ya, Nonaktifkan' : 'Ya, Aktifkan';
      statusModalConfirmBtn.className = willDeactivate
        ? 'mu-btn-confirm-danger'
        : 'mu-btn-confirm-danger is-activate';
    }

    statusModalBackdrop.classList.add('active');
    statusModalBackdrop.setAttribute('aria-hidden', 'false');
  }

  function closeStatusConfirmModal() {
    if (!statusModalBackdrop) return;
    pendingStatusTarget = null;
    statusModalBackdrop.classList.remove('active');
    statusModalBackdrop.setAttribute('aria-hidden', 'true');
  }

  async function confirmStatusChange() {
    if (!pendingStatusTarget || isTogglingStatus) return;
    const targetUser = pendingStatusTarget;
    const nextActive = !targetUser.is_active;

    isTogglingStatus = true;
    if (statusModalConfirmBtn) statusModalConfirmBtn.disabled = true;

    try {
      const token = await ensureCsrfToken();
      const response = await fetch(`${API_BASE}/users/${targetUser.id}/status`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'X-CSRF-Token': token } : {})
        },
        body: JSON.stringify({ is_active: nextActive })
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) {
        showToast(data.message || 'Gagal memperbarui status pengguna.', 'error');
        closeStatusConfirmModal();
        return;
      }

      closeStatusConfirmModal();
      showToast(data.message || 'Status pengguna berhasil diperbarui.', 'success');
      await fetchUsers();
    } catch (_err) {
      showToast('Koneksi ke server gagal saat mengubah status pengguna.', 'error');
    } finally {
      isTogglingStatus = false;
      if (statusModalConfirmBtn) statusModalConfirmBtn.disabled = false;
    }
  }

  /* =========================================================================
     6. FIXED PUSH SIDEBAR LOGIC (Delegated to Unified window.OSTOCK_SIDEBAR)
     ========================================================================= */
  function toggleSidebar(forceState) {
    if (window.OSTOCK_SIDEBAR) {
      if (typeof forceState === 'boolean') {
        window.OSTOCK_SIDEBAR.applyState(forceState, true);
      } else {
        window.OSTOCK_SIDEBAR.toggle();
      }
    }
  }

  // Notification Dropdown Toggle (User profile dropdown is unified in account-menu.js)
  if (notificationBtn && notificationDropdown) {
    notificationBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      notificationDropdown.classList.toggle('active');
      if (userDropdown) userDropdown.classList.remove('active', 'is-open');
    });
  }

  document.addEventListener('click', (e) => {
    if (
      notificationDropdown &&
      !notificationDropdown.contains(e.target) &&
      notificationBtn &&
      !notificationBtn.contains(e.target)
    ) {
      notificationDropdown.classList.remove('active');
    }
  });

  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      try {
        await fetch(`${API_BASE}/auth/logout`, {
          method: 'POST',
          credentials: 'include'
        });
      } catch (_err) {
        // Proceed with redirect even if logout call fails
      }
      window.location.href = 'index.html';
    });
  }

  /* =========================================================================
     7. EVENT BINDINGS
     ========================================================================= */
  if (userSearchInput) {
    userSearchInput.addEventListener('input', () => {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(() => {
        currentPage = 1;
        fetchUsers();
      }, 250);
    });
  }

  if (filterRoleSelect) {
    filterRoleSelect.addEventListener('change', () => {
      currentPage = 1;
      fetchUsers();
    });
  }

  if (filterStatusSelect) {
    filterStatusSelect.addEventListener('change', () => {
      currentPage = 1;
      fetchUsers();
    });
  }

  if (btnAddUser) btnAddUser.addEventListener('click', openAddUserModal);
  if (userModalCloseBtn) userModalCloseBtn.addEventListener('click', closeUserModal);
  if (userModalCancelBtn) userModalCancelBtn.addEventListener('click', closeUserModal);
  if (userModalBackdrop) {
    userModalBackdrop.addEventListener('click', (e) => {
      if (e.target === userModalBackdrop) closeUserModal();
    });
  }

  if (userRoleSelect) {
    userRoleSelect.addEventListener('change', syncAreaFieldRequirement);
  }

  if (userStatusToggle && userStatusText) {
    userStatusToggle.addEventListener('change', () => {
      userStatusText.textContent = userStatusToggle.checked ? 'Aktif' : 'Nonaktif';
    });
  }

  if (toggleTempPwdBtn) {
    toggleTempPwdBtn.addEventListener('click', () => {
      toggleInputEye(userTempPasswordInput, toggleTempPwdBtn);
    });
  }

  if (toggleConfirmPwdBtn) {
    toggleConfirmPwdBtn.addEventListener('click', () => {
      toggleInputEye(userConfirmPasswordInput, toggleConfirmPwdBtn);
    });
  }

  if (userForm) {
    userForm.addEventListener('submit', handleUserFormSubmit);
  }

  if (statusModalCloseBtn) statusModalCloseBtn.addEventListener('click', closeStatusConfirmModal);
  if (statusModalCancelBtn) statusModalCancelBtn.addEventListener('click', closeStatusConfirmModal);
  if (statusModalConfirmBtn) statusModalConfirmBtn.addEventListener('click', confirmStatusChange);
  if (statusModalBackdrop) {
    statusModalBackdrop.addEventListener('click', (e) => {
      if (e.target === statusModalBackdrop) closeStatusConfirmModal();
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (userModalBackdrop && userModalBackdrop.classList.contains('active')) {
        closeUserModal();
      } else if (statusModalBackdrop && statusModalBackdrop.classList.contains('active')) {
        closeStatusConfirmModal();
      } else if (appLayout && appLayout.classList.contains('sidebar-open') && window.innerWidth <= 768) {
        toggleSidebar(false);
      }
    }
  });

  initSessionAndBoot();

  if (window.OSTOCK_REALTIME) {
    window.OSTOCK_REALTIME.subscribe(
      ['user:created', 'user:updated', 'user:activated', 'user:deactivated', 'user:permissions-updated'],
      () => fetchUsers(),
      { debounceMs: 250 }
    );
    window.OSTOCK_REALTIME.onReconnect(() => fetchUsers());
  }
});

