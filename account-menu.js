/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - UNIFIED NAVBAR ACCOUNT DROPDOWN CONTROLLER
 * Single source of truth for:
 * 1. User Profile Dropdown toggle, outside-click close, Escape key, keyboard UX.
 * 2. Real user profile hydration (Avatar, Name, Email, Role badge).
 * 3. Consistent logout handler calling /api/auth/logout.
 * 4. Role-based menu visibility (Admin: Manage User; Pimpinan: Persetujuan).
 * =============================================================================
 */

(function (globalScope) {
  'use strict';

  function formatRoleLabel(role) {
    const clean = String(role || '').trim().toLowerCase();
    if (!clean) return 'Admin';
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  }

  function applyRoleBadgeStyle(el, role) {
    if (!el) return;
    const clean = String(role || '').trim().toLowerCase();
    el.textContent = formatRoleLabel(clean);
    el.classList.remove('role-admin', 'role-operator', 'role-pimpinan', 'role-user');
    if (clean) {
      el.classList.add(`role-${clean}`);
    }
  }

  const DEFAULT_AVATAR_SVG =
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="#FFFFFF" aria-hidden="true">' +
    '<path d="M12 12c2.485 0 4.5-2.015 4.5-4.5S14.485 3 12 3 7.5 5.015 7.5 7.5 9.515 12 12 12zm0 2.25c-3.007 0-9 1.508-9 4.5V21h18v-2.25c0-2.992-5.993-4.5-9-4.5z"/>' +
    '</svg>';

  function renderAvatarContainer(container, avatarUrl, userName) {
    if (!container) return;
    const apiConfig = globalScope.OSTOCK_API_CONFIG;
    const apiOrigin = apiConfig
      ? apiConfig.API_BASE_URL.replace(/\/api\/?$/, '')
      : (globalScope.location && globalScope.location.origin) || 'http://localhost:3000';

    if (!avatarUrl) {
      container.innerHTML = DEFAULT_AVATAR_SVG;
      return;
    }

    const fullSrc = /^https?:\/\//i.test(avatarUrl)
      ? avatarUrl
      : `${apiOrigin}${avatarUrl.startsWith('/') ? '' : '/'}${avatarUrl}`;

    const img = document.createElement('img');
    img.className = container.classList.contains('dropdown-avatar')
      ? 'dropdown-avatar-img'
      : 'user-avatar-img';
    img.alt = `Foto profil ${userName || 'pengguna'}`;
    img.src = fullSrc;
    img.onerror = function () {
      container.innerHTML = DEFAULT_AVATAR_SVG;
    };

    container.innerHTML = '';
    container.appendChild(img);
  }

  function applyNotificationPreference(prefs) {
    const enabled = !prefs || prefs.in_app_notifications !== false;
    document.querySelectorAll('.notification-indicator').forEach((dot) => {
      dot.style.display = enabled ? '' : 'none';
    });
  }

  let currentNormalizedRole = '';

  function getApprovalBadgeElement() {
    return document.getElementById('navPersetujuanBadge') || document.getElementById('persetujuanSidebarBadge');
  }

  function updateApprovalBadge(count) {
    const badge = getApprovalBadgeElement();
    if (!badge) return;
    const numeric = Number(count);
    if (!Number.isFinite(numeric) || numeric < 0) return;
    badge.textContent = String(numeric);
    badge.style.display = numeric > 0 ? 'inline-flex' : 'none';
  }

  async function refreshPendingApprovalBadge() {
    if (currentNormalizedRole !== 'pimpinan') return null;
    const badge = getApprovalBadgeElement();
    const apiConfig = globalScope.OSTOCK_API_CONFIG;
    if (!badge || !apiConfig || typeof apiConfig.apiFetch !== 'function') return null;

    try {
      const res = await apiConfig.apiFetch('/dashboard/summary', { method: 'GET' });
      if (res && res.ok && res.data && res.data.sessions && res.data.sessions.pending_approval !== undefined) {
        const pending = Number(res.data.sessions.pending_approval || 0);
        updateApprovalBadge(pending);
        return pending;
      }
    } catch (_err) {
      // Do not overwrite badge to 0 on transient network/API failure
    }
    return null;
  }

  function ensureApprovalBadgeRealtime() {
    if (globalScope.__OSTOCK_APPROVAL_BADGE_BOUND__) return;
    const rt = globalScope.OSTOCK_REALTIME;
    if (!rt || typeof rt.subscribe !== 'function') return;

    globalScope.__OSTOCK_APPROVAL_BADGE_BOUND__ = true;
    rt.subscribe(
      [
        'opname:submitted',
        'opname:approved',
        'opname:rejected',
        'opname:created',
        'opname:updated',
        'opname:returned',
        'approval:updated'
      ],
      () => {
        refreshPendingApprovalBadge();
      },
      { debounceMs: 200 }
    );

    if (typeof rt.onReconnect === 'function') {
      rt.onReconnect(() => {
        refreshPendingApprovalBadge();
      });
    }
  }

  function applyProfileSummaryToNavbar(user, preferences) {
    if (!user) return;
    const apiConfig = globalScope.OSTOCK_API_CONFIG;

    const navUserName = document.getElementById('navUserName');
    const navUserRole = document.getElementById('navUserRole');
    const dropdownUserFullname = document.getElementById('dropdownUserFullname');
    const dropdownUserEmail = document.getElementById('dropdownUserEmail');
    const dropdownUserRole = document.getElementById('dropdownUserRole');
    const headerUserName = document.getElementById('headerUserName');
    const navManageUserItem = document.getElementById('navManageUserItem');
    const navPersetujuanItem = document.getElementById('navPersetujuanItem');
    const navKeuanganItem = document.getElementById('navKeuanganItem');

    const displayName = user.name || user.nama_lengkap || user.username || '-';
    const roleLabel = formatRoleLabel(user.role);
    const normalizedRole = String(user.role || '').trim().toLowerCase();
    currentNormalizedRole = normalizedRole;

    if (navUserName) navUserName.textContent = displayName;
    if (navUserRole) navUserRole.textContent = roleLabel;
    if (headerUserName) headerUserName.textContent = displayName;
    if (dropdownUserFullname) dropdownUserFullname.textContent = displayName;
    if (dropdownUserEmail) dropdownUserEmail.textContent = user.email || '-';
    applyRoleBadgeStyle(dropdownUserRole, normalizedRole);

    if (navManageUserItem) {
      navManageUserItem.style.display = normalizedRole === 'admin' ? 'block' : 'none';
    }
    if (navPersetujuanItem) {
      navPersetujuanItem.style.display = normalizedRole === 'pimpinan' ? 'block' : 'none';
    }
    if (navKeuanganItem) {
      navKeuanganItem.style.display = normalizedRole === 'pimpinan' ? 'block' : 'none';
    }

    if (normalizedRole === 'pimpinan') {
      ensureApprovalBadgeRealtime();
      refreshPendingApprovalBadge();
    }

    const navAvatar = document.querySelector('#userProfileBtn .user-avatar');
    const dropdownAvatar = document.getElementById('dropdownUserAvatar');
    renderAvatarContainer(navAvatar, user.avatar_url || null, displayName);
    renderAvatarContainer(dropdownAvatar, user.avatar_url || null, displayName);

    if (preferences && apiConfig && typeof apiConfig.setUserPreferences === 'function') {
      apiConfig.setUserPreferences(preferences);
    }
    applyNotificationPreference(preferences);
  }

  function highlightCurrentDropdownItem() {
    const pathname = (globalScope.location && globalScope.location.pathname) || '';
    if (!pathname.endsWith('/profile.html') && pathname !== '/profile.html') return;

    const params = new URLSearchParams(globalScope.location.search || '');
    const activeTab = params.get('tab') || 'account';

    const btnProfile = document.getElementById('btnViewProfile');
    const btnSecurity = document.getElementById('btnViewSecurity');
    const btnActivities = document.getElementById('btnViewActivities');

    [btnProfile, btnSecurity, btnActivities].forEach((el) => {
      if (el) el.classList.remove('is-current');
    });

    if (activeTab === 'security' && btnSecurity) {
      btnSecurity.classList.add('is-current');
    } else if (activeTab === 'activities' && btnActivities) {
      btnActivities.classList.add('is-current');
    } else if (btnProfile) {
      btnProfile.classList.add('is-current');
    }
  }

  function isDropdownOpen(userDropdown) {
    if (!userDropdown) return false;
    return userDropdown.classList.contains('is-open') || userDropdown.classList.contains('active');
  }

  function openUserDropdown(userDropdown, userProfileBtn) {
    if (!userDropdown) return;
    const notificationDropdown = document.getElementById('notificationDropdown');
    if (notificationDropdown) notificationDropdown.classList.remove('is-open', 'active');

    userDropdown.classList.add('is-open');
    userDropdown.classList.remove('active');
    if (userProfileBtn) {
      userProfileBtn.setAttribute('aria-expanded', 'true');
    }
  }

  function closeUserDropdown(userDropdown, userProfileBtn) {
    if (!userDropdown) return;
    userDropdown.classList.remove('is-open', 'active');
    if (userProfileBtn) {
      userProfileBtn.setAttribute('aria-expanded', 'false');
    }
  }

  function toggleUserDropdown(userDropdown, userProfileBtn) {
    if (isDropdownOpen(userDropdown)) {
      closeUserDropdown(userDropdown, userProfileBtn);
    } else {
      openUserDropdown(userDropdown, userProfileBtn);
    }
  }

  async function handleGlobalLogout() {
    try {
      const apiConfig = globalScope.OSTOCK_API_CONFIG;
      if (apiConfig && typeof apiConfig.apiFetch === 'function') {
        await apiConfig.apiFetch('/auth/logout', { method: 'POST' });
      } else {
        await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
      }
    } catch (_err) {
      // Non-fatal
    } finally {
      try {
        sessionStorage.clear();
        localStorage.removeItem('ostock_user');
      } catch (_e) {}
      globalScope.location.href = 'index.html';
    }
  }

  function initUnifiedDropdownController() {
    const userProfileBtn = document.getElementById('userProfileBtn');
    const userDropdown = document.getElementById('userDropdown');
    if (!userProfileBtn || !userDropdown) return;

    if (userProfileBtn._unifiedDropdownBound) return;
    userProfileBtn._unifiedDropdownBound = true;

    const pathname = (globalScope.location && globalScope.location.pathname) || '';
    const isProfilePage = pathname.endsWith('/profile.html');

    // Sync aria-expanded whenever class changes
    const observer = new MutationObserver(() => {
      userProfileBtn.setAttribute('aria-expanded', isDropdownOpen(userDropdown) ? 'true' : 'false');
    });
    observer.observe(userDropdown, { attributes: true, attributeFilter: ['class'] });

    // Primary click toggle on userProfileBtn
    userProfileBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleUserDropdown(userDropdown, userProfileBtn);
    });

    // Close when clicking outside both userDropdown and userProfileBtn
    document.addEventListener('click', (e) => {
      if (isDropdownOpen(userDropdown)) {
        if (!userDropdown.contains(e.target) && !userProfileBtn.contains(e.target)) {
          closeUserDropdown(userDropdown, userProfileBtn);
        }
      }
    });

    // Click inside dropdown: do not close when clicking non-interactive elements (headers, info, dividers)
    userDropdown.addEventListener('click', (e) => {
      const link = e.target.closest('a.dropdown-link');
      const btn = e.target.closest('button.logout-btn');

      if (!link && !btn) {
        // Prevent background click from closing
        e.stopPropagation();
        return;
      }

      if (btn && btn.id === 'logoutBtn') {
        e.preventDefault();
        e.stopPropagation();
        closeUserDropdown(userDropdown, userProfileBtn);
        handleGlobalLogout();
        return;
      }

      if (link && isProfilePage && typeof globalScope.__OSTOCK_HANDLE_PROFILE_LINK__ === 'function') {
        const href = link.getAttribute('href') || '';
        if (href.startsWith('profile.html')) {
          e.preventDefault();
          closeUserDropdown(userDropdown, userProfileBtn);
          globalScope.__OSTOCK_HANDLE_PROFILE_LINK__(href);
        }
      }
    });

    // Logout button handler (if present)
    const logoutBtn = userDropdown.querySelector('#logoutBtn') || document.getElementById('logoutBtn');
    if (logoutBtn && !logoutBtn._logoutHandlerBound) {
      logoutBtn._logoutHandlerBound = true;
      logoutBtn.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        closeUserDropdown(userDropdown, userProfileBtn);
        await handleGlobalLogout();
      });
    }

    // Keyboard controls on userProfileBtn: Enter / Space / ArrowDown opens dropdown
    userProfileBtn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleUserDropdown(userDropdown, userProfileBtn);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (!isDropdownOpen(userDropdown)) {
          openUserDropdown(userDropdown, userProfileBtn);
        }
        const firstItem = userDropdown.querySelector('.dropdown-link');
        if (firstItem) firstItem.focus();
      }
    });

    // Keyboard navigation & Escape inside dropdown
    userDropdown.addEventListener('keydown', (e) => {
      const items = Array.from(userDropdown.querySelectorAll('.dropdown-link'));
      if (items.length === 0) return;

      const idx = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        items[(idx + 1) % items.length].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        items[(idx - 1 + items.length) % items.length].focus();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeUserDropdown(userDropdown, userProfileBtn);
        userProfileBtn.focus();
      }
    });

    // Global Escape key closes dropdown
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isDropdownOpen(userDropdown)) {
        closeUserDropdown(userDropdown, userProfileBtn);
      }
    });
  }

  async function hydrateFromProfileApi() {
    const apiConfig = globalScope.OSTOCK_API_CONFIG;
    if (!apiConfig || !globalScope.location.protocol.startsWith('http')) return null;

    // 1. Try profile endpoint
    try {
      const res = await apiConfig.apiFetch(apiConfig.ENDPOINTS.profile.base, { method: 'GET' });
      if (res && res.ok && res.data && res.data.user) {
        applyProfileSummaryToNavbar(res.data.user, res.data.preferences || null);
        highlightCurrentDropdownItem();
        globalScope.dispatchEvent(
          new CustomEvent('ostock:profile-loaded', {
            detail: res.data
          })
        );
        return res.data;
      }
    } catch (_err) {}

    // 2. Fallback to /auth/me session endpoint
    try {
      const authRes = await apiConfig.apiFetch('/auth/me', { method: 'GET' });
      const authData = authRes && authRes.data ? authRes.data : authRes;
      if (authData && (authData.user || authData.authenticated)) {
        const u = authData.user || authData;
        applyProfileSummaryToNavbar(u, null);
        highlightCurrentDropdownItem();
        return authData;
      }
    } catch (_err) {}

    return null;
  }

  globalScope.OSTOCK_ACCOUNT_MENU = Object.freeze({
    applyProfileSummaryToNavbar,
    applyNotificationPreference,
    highlightCurrentDropdownItem,
    hydrateFromProfileApi,
    refreshPendingApprovalBadge,
    updateApprovalBadge,
    renderAvatarContainer,
    formatRoleLabel,
    openUserDropdown: (drop, btn) => openUserDropdown(drop || document.getElementById('userDropdown'), btn || document.getElementById('userProfileBtn')),
    closeUserDropdown: (drop, btn) => closeUserDropdown(drop || document.getElementById('userDropdown'), btn || document.getElementById('userProfileBtn')),
    toggleUserDropdown: (drop, btn) => toggleUserDropdown(drop || document.getElementById('userDropdown'), btn || document.getElementById('userProfileBtn')),
    isDropdownOpen: (drop) => isDropdownOpen(drop || document.getElementById('userDropdown'))
  });

  document.addEventListener('DOMContentLoaded', () => {
    highlightCurrentDropdownItem();
    initUnifiedDropdownController();
    hydrateFromProfileApi();
  });
})(window);
