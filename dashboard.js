/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - DASHBOARD LOGIC
 * Dynamic Session Authentication, Chart Interactions, and Opname Modals
 * =============================================================================
 */

document.addEventListener('DOMContentLoaded', () => {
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

  // Elements: User Display
  const navUserName = document.getElementById('navUserName');
  const navUserRole = document.getElementById('navUserRole');
  const headerUserName = document.getElementById('headerUserName');
  const dropdownUserFullname = document.getElementById('dropdownUserFullname');
  const dropdownUserEmail = document.getElementById('dropdownUserEmail');

  // Elements: Dropdowns & Navigation
  const appLayout = document.getElementById('appLayout');
  const userProfileBtn = document.getElementById('userProfileBtn');
  const userDropdown = document.getElementById('userDropdown');
  const notificationBtn = document.getElementById('notificationBtn');
  const notificationDropdown = document.getElementById('notificationDropdown');
  const hamburgerBtn = document.getElementById('hamburgerBtn');
  const sidebarDrawer = document.getElementById('sidebarDrawer');
  const sidebarOverlay = document.getElementById('sidebarOverlay');
  const sidebarCloseBtn = document.getElementById('sidebarCloseBtn');
  const logoutBtn = document.getElementById('logoutBtn');

  // Elements: Modals & Actions
  const modalBackdrop = document.getElementById('modalBackdrop');
  const modalTitle = document.getElementById('modalTitle');
  const modalBody = document.getElementById('modalBody');
  const modalCloseBtn = document.getElementById('modalCloseBtn');
  const modalOkBtn = document.getElementById('modalOkBtn');
  const btnCreateOpname = document.getElementById('btnCreateOpname');
  const toastContainer = document.getElementById('toastContainer');

  /* =========================================================================
     1. SESSION & USER AUTHENTICATION CHECK
     ========================================================================= */
  async function loadUserSession() {
    if (window.location.protocol === 'file:') {
      window.location.replace(resolveAppRedirect('index.html', 'index.html'));
      return;
    }

    try {
      const response = await fetch(`${API_BASE}/auth/me`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json'
        },
        credentials: 'include' // Transmit HTTP-only session cookie
      });

      if (response.ok) {
        const data = await response.json();
        if (data.authenticated && data.user) {
          if (data.user.must_change_password) {
            window.location.replace(resolveAppRedirect('change-password.html', 'change-password.html'));
            return;
          }
          applyUserData(data.user);
          await loadDashboardMetrics();
          return;
        }
      }

      // Reject unauthenticated access to Dashboard
      window.location.replace(resolveAppRedirect('index.html', 'index.html'));
    } catch (err) {
      console.warn('[ACM Dashboard] Gagal memeriksa sesi. Mengalihkan ke login.', err);
      window.location.replace(resolveAppRedirect('index.html', 'index.html'));
    }
  }

  function applyUserData(user) {
    const displayName = user.name || user.username || 'Haffiz Putra';
    const roleCapitalized = user.role ? (user.role.charAt(0).toUpperCase() + user.role.slice(1)) : 'Admin';
    const email = user.email || 'admin@adityacreatives.co.id';
    const navManageUserItem = document.getElementById('navManageUserItem');
    const navPersetujuanItem = document.getElementById('navPersetujuanItem');

    const normalizedRole = String(user.role || '').trim().toLowerCase();
    if (navManageUserItem) {
      navManageUserItem.style.display = normalizedRole === 'admin' ? 'block' : 'none';
    }
    if (navPersetujuanItem) {
      navPersetujuanItem.style.display = normalizedRole === 'pimpinan' ? 'block' : 'none';
    }

    // Role-specific button visibility: Only operator can create stock opname
    if (btnCreateOpname) {
      if (normalizedRole === 'operator') {
        btnCreateOpname.style.display = 'inline-flex';
      } else {
        btnCreateOpname.style.display = 'none';
      }
    }

    if (navUserName) navUserName.textContent = displayName;
    if (navUserRole) navUserRole.textContent = roleCapitalized;
    if (headerUserName) headerUserName.textContent = displayName;
    if (dropdownUserFullname) dropdownUserFullname.textContent = displayName;
    if (dropdownUserEmail) dropdownUserEmail.textContent = email;
  }

  function applyDefaultFallbackUser() {
    applyUserData({
      name: 'Haffiz Putra',
      role: 'Admin',
      email: 'admin@adityacreatives.co.id'
    });
  }

  /* =========================================================================
     2. LOGOUT FUNCTIONALITY
     ========================================================================= */
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      try {
        await fetch(`${API_BASE}/auth/logout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include'
        });
      } catch (err) {
        console.warn('[ACM Dashboard] Logout API error:', err);
      } finally {
        showToast('Berhasil keluar dari akun.', 'info');
        setTimeout(() => {
          window.location.href = resolveAppRedirect('index.html', 'index.html');
        }, 600);
      }
    });
  }

  /* =========================================================================
     3. DROPDOWNS & SIDEBAR DRAWER CONTROLS
     ========================================================================= */
  // Notification Dropdown Toggle (User profile dropdown is unified in account-menu.js)
  if (notificationBtn && notificationDropdown) {
    notificationBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      notificationDropdown.classList.toggle('is-open');
      if (userDropdown) userDropdown.classList.remove('is-open', 'active');
    });
  }

  // Close notification dropdown on outside click
  document.addEventListener('click', (e) => {
    if (notificationDropdown && !notificationDropdown.contains(e.target) && !notificationBtn.contains(e.target)) {
      notificationDropdown.classList.remove('is-open');
    }
  });

  // Push Sidebar Layout Open/Close/Toggle (Delegated to Unified window.OSTOCK_SIDEBAR)
  function openSidebar() {
    if (window.OSTOCK_SIDEBAR) {
      window.OSTOCK_SIDEBAR.open();
    } else {
      if (appLayout) appLayout.classList.add('sidebar-open');
      if (sidebarDrawer) sidebarDrawer.setAttribute('aria-hidden', 'false');
      if (hamburgerBtn) {
        hamburgerBtn.setAttribute('aria-expanded', 'true');
        hamburgerBtn.setAttribute('aria-hidden', 'true');
        hamburgerBtn.tabIndex = -1;
      }
      setTimeout(() => window.dispatchEvent(new Event('resize')), 300);
    }
  }

  function closeSidebar() {
    if (window.OSTOCK_SIDEBAR) {
      window.OSTOCK_SIDEBAR.close();
    } else {
      if (appLayout) appLayout.classList.remove('sidebar-open');
      if (sidebarDrawer) sidebarDrawer.setAttribute('aria-hidden', 'true');
      if (hamburgerBtn) {
        hamburgerBtn.setAttribute('aria-expanded', 'false');
        hamburgerBtn.setAttribute('aria-hidden', 'false');
        hamburgerBtn.tabIndex = 0;
      }
      setTimeout(() => window.dispatchEvent(new Event('resize')), 300);
    }
  }

  function toggleSidebar() {
    if (window.OSTOCK_SIDEBAR) {
      window.OSTOCK_SIDEBAR.toggle();
    } else if (appLayout && appLayout.classList.contains('sidebar-open')) {
      closeSidebar();
    } else {
      openSidebar();
    }
  }

  /* =========================================================================
     4. MODAL DIALOGS (Table Action & Create Opname)
     ========================================================================= */
  function openModal(title, htmlContent) {
    if (!modalBackdrop) return;
    if (modalTitle) modalTitle.textContent = title;
    if (modalBody) modalBody.innerHTML = htmlContent;
    modalBackdrop.classList.add('is-open');
    modalBackdrop.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closeModal() {
    if (!modalBackdrop) return;
    modalBackdrop.classList.remove('is-open');
    modalBackdrop.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  if (modalCloseBtn) modalCloseBtn.addEventListener('click', closeModal);
  if (modalOkBtn) modalOkBtn.addEventListener('click', closeModal);
  if (modalBackdrop) {
    modalBackdrop.addEventListener('click', (e) => {
      if (e.target === modalBackdrop) closeModal();
    });
  }

  // Keyboard accessibility (Escape key closes drawer on mobile and modals)
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal();
      if (window.innerWidth <= 768) {
        closeSidebar();
      }
      if (userDropdown) userDropdown.classList.remove('is-open');
      if (notificationDropdown) notificationDropdown.classList.remove('is-open');
    }
  });

  // Action: "+ Buat Stok Opname"
  if (btnCreateOpname) {
    btnCreateOpname.addEventListener('click', () => {
      window.location.href = 'stock-opname.html';
    });
  }

  /* =========================================================================
     4B. DYNAMIC DASHBOARD METRICS FROM BACKEND
     ========================================================================= */
  async function loadDashboardMetrics() {
    try {
      const response = await fetch(`${API_BASE}/dashboard/overview`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include'
      });
      if (!response.ok) return;

      const resData = await response.json();
      const overview = (resData && resData.data) ? resData.data : resData;
      if (!overview) return;

      const statTotalBarang = document.getElementById('statTotalBarang');
      const statStokSesuai = document.getElementById('statStokSesuai');
      const statStokSelisih = document.getElementById('statStokSelisih');
      const statProsesOpname = document.getElementById('statProsesOpname');
      const navPersetujuanBadge = document.getElementById('navPersetujuanBadge');

      const kpis = overview.kpis || overview.metrics || overview;
      if (statTotalBarang && (kpis.total_barang !== undefined || kpis.total_items !== undefined)) {
        const val = kpis.total_barang !== undefined ? kpis.total_barang : kpis.total_items;
        statTotalBarang.textContent = Number(val).toLocaleString('id-ID');
      }
      if (statStokSesuai && (kpis.stok_sesuai !== undefined || kpis.matched_items !== undefined)) {
        const val = kpis.stok_sesuai !== undefined ? kpis.stok_sesuai : kpis.matched_items;
        statStokSesuai.textContent = Number(val).toLocaleString('id-ID');
      }
      if (statStokSelisih && (kpis.stok_selisih !== undefined || kpis.discrepancy_items !== undefined)) {
        const val = kpis.stok_selisih !== undefined ? kpis.stok_selisih : kpis.discrepancy_items;
        statStokSelisih.textContent = Number(val).toLocaleString('id-ID');
      }
      if (statProsesOpname && (kpis.proses_opname !== undefined || kpis.in_progress_sessions !== undefined)) {
        const val = kpis.proses_opname !== undefined ? kpis.proses_opname : kpis.in_progress_sessions;
        statProsesOpname.textContent = Number(val).toLocaleString('id-ID');
      }
      if (navPersetujuanBadge && (kpis.pending_approval !== undefined || kpis.pending_sessions !== undefined || kpis.menunggu_persetujuan !== undefined)) {
        const val = kpis.pending_approval !== undefined
          ? kpis.pending_approval
          : (kpis.menunggu_persetujuan !== undefined ? kpis.menunggu_persetujuan : kpis.pending_sessions);
        navPersetujuanBadge.textContent = val;
        navPersetujuanBadge.style.display = val > 0 ? 'inline-flex' : 'none';
      }

      // Update Doughnut Chart & Legend from live database KPIs
      const sesuaiVal = Number(kpis.stok_sesuai || 0);
      const lebihVal = Number(kpis.stok_lebih || 0);
      const kurangVal = Number(kpis.stok_kurang || 0);
      const totalChecked = sesuaiVal + lebihVal + kurangVal;
      const totalBarangVal = Number(kpis.total_barang !== undefined ? kpis.total_barang : totalChecked);

      const donutValueEl = document.querySelector('.donut-value');
      if (donutValueEl) {
        donutValueEl.textContent = totalBarangVal.toLocaleString('id-ID');
      }

      const legendStats = document.querySelectorAll('.chart-legend .legend-stat');
      const pct = (n) => (totalChecked > 0 ? Math.round((n / totalChecked) * 100) : 0);
      if (legendStats.length >= 3) {
        legendStats[0].textContent = `${sesuaiVal.toLocaleString('id-ID')} (${pct(sesuaiVal)}%)`;
        legendStats[1].textContent = `${lebihVal.toLocaleString('id-ID')} (${pct(lebihVal)}%)`;
        legendStats[2].textContent = `${kurangVal.toLocaleString('id-ID')} (${pct(kurangVal)}%)`;
      }

      const CIRC = 452.39;
      const segGreen = document.querySelector('.segment-green');
      const segAmber = document.querySelector('.segment-amber');
      const segRed = document.querySelector('.segment-red');
      if (segGreen && segAmber && segRed) {
        if (totalChecked > 0) {
          const lenG = (sesuaiVal / totalChecked) * CIRC;
          const lenA = (lebihVal / totalChecked) * CIRC;
          const lenR = (kurangVal / totalChecked) * CIRC;
          segGreen.setAttribute('stroke-dasharray', `${lenG.toFixed(2)} ${CIRC}`);
          segGreen.setAttribute('stroke-dashoffset', '0');
          segAmber.setAttribute('stroke-dasharray', `${lenA.toFixed(2)} ${CIRC}`);
          segAmber.setAttribute('stroke-dashoffset', `-${lenG.toFixed(2)}`);
          segRed.setAttribute('stroke-dasharray', `${lenR.toFixed(2)} ${CIRC}`);
          segRed.setAttribute('stroke-dashoffset', `-${(lenG + lenA).toFixed(2)}`);
        } else {
          segGreen.setAttribute('stroke-dasharray', `0 ${CIRC}`);
          segAmber.setAttribute('stroke-dasharray', `0 ${CIRC}`);
          segRed.setAttribute('stroke-dasharray', `0 ${CIRC}`);
        }
      }

      // Update Recent Stock Opname Activities Table
      const activities = Array.isArray(overview.recentActivities) ? overview.recentActivities : null;
      const opnameTbody = document.querySelector('.opname-table tbody');
      if (opnameTbody && activities) {
        const escapeHtml = (str) => String(str || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
        const fmtDate = (raw) => {
          if (!raw) return '-';
          const d = new Date(raw);
          if (isNaN(d.getTime())) return String(raw);
          const dd = String(d.getDate()).padStart(2, '0');
          const mm = String(d.getMonth() + 1).padStart(2, '0');
          return `${dd}-${mm}-${d.getFullYear()}`;
        };
        const statusInfo = (st) => {
          const s = String(st || '').toLowerCase();
          if (s === 'approved' || s === 'selesai') return { cls: 'badge-selesai', label: 'Selesai' };
          if (s === 'rejected' || s === 'ditolak') return { cls: 'badge-selisih', label: 'Ditolak' };
          if (s === 'pending_approval' || s === 'submitted') return { cls: 'badge-menunggu', label: 'Menunggu' };
          if (s === 'draft' || s === 'dijadwalkan') return { cls: 'badge-berjalan', label: 'Dijadwalkan' };
          return { cls: 'badge-berjalan', label: 'Berjalan' };
        };

        if (activities.length === 0) {
          opnameTbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#64748B;padding:24px;">Belum ada aktivitas stock opname.</td></tr>';
        } else {
          opnameTbody.innerHTML = activities.map((act, idx) => {
            const st = statusInfo(act.status);
            return `
              <tr>
                <td class="td-no">${idx + 1}</td>
                <td class="td-tanggal">${escapeHtml(fmtDate(act.opname_date))}</td>
                <td class="td-kegiatan">${escapeHtml(act.title)}</td>
                <td class="td-gudang">${escapeHtml(act.warehouse_name || '-')}</td>
                <td class="td-status"><span class="badge ${st.cls}">${st.label}</span></td>
                <td class="td-aksi"><a href="detail-opname.html?id=${Number(act.id)}" class="btn-action" style="text-decoration:none;">Lihat</a></td>
              </tr>
            `;
          }).join('');
        }
      }
    } catch (err) {
      console.warn('[ACM Dashboard] Failed to load live overview metrics:', err);
    }
  }

  // Action: Row "Lihat" buttons
  const actionButtons = document.querySelectorAll('.btn-action');
  actionButtons.forEach(btn => {
    btn.addEventListener('click', (e) => {
      const row = e.target.closest('tr');
      if (!row) return;

      const no = row.querySelector('.td-no')?.textContent || '';
      const tanggal = row.querySelector('.td-tanggal')?.textContent || '';
      const kegiatan = row.querySelector('.td-kegiatan')?.textContent || '';
      const gudang = row.querySelector('.td-gudang')?.textContent || '';
      const statusBadge = row.querySelector('.td-status .badge');
      const statusText = statusBadge?.textContent || '';
      const isSelesai = statusText === 'Selesai';

      openModal(
        `Rincian ${kegiatan}`,
        `
        <div style="display: flex; flex-direction: column; gap: 12px; font-size: 13px;">
          <div style="display: grid; grid-template-columns: 120px 1fr; gap: 8px; border-bottom: 1px solid #F1F5F9; padding-bottom: 8px;">
            <span style="color: #64748B;">Nomor Urut:</span>
            <strong>${no}</strong>
          </div>
          <div style="display: grid; grid-template-columns: 120px 1fr; gap: 8px; border-bottom: 1px solid #F1F5F9; padding-bottom: 8px;">
            <span style="color: #64748B;">Tanggal:</span>
            <strong>${tanggal}</strong>
          </div>
          <div style="display: grid; grid-template-columns: 120px 1fr; gap: 8px; border-bottom: 1px solid #F1F5F9; padding-bottom: 8px;">
            <span style="color: #64748B;">Nama Kegiatan:</span>
            <strong>${kegiatan}</strong>
          </div>
          <div style="display: grid; grid-template-columns: 120px 1fr; gap: 8px; border-bottom: 1px solid #F1F5F9; padding-bottom: 8px;">
            <span style="color: #64748B;">Lokasi Gudang:</span>
            <strong>${gudang}</strong>
          </div>
          <div style="display: grid; grid-template-columns: 120px 1fr; gap: 8px;">
            <span style="color: #64748B;">Status Opname:</span>
            <span>
              <span class="badge ${isSelesai ? 'badge-selesai' : 'badge-berjalan'}">${statusText}</span>
            </span>
          </div>
        </div>
        `
      );
    });
  });

  /* =========================================================================
     5. TOAST NOTIFICATION HELPER
     ========================================================================= */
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
    }, 3000);
  }

  // Initialize Session
  loadUserSession();

  if (window.OSTOCK_REALTIME) {
    window.OSTOCK_REALTIME.subscribe(
      [
        'dashboard:updated',
        'opname:created',
        'opname:started',
        'opname:item-updated',
        'opname:progress-updated',
        'opname:submitted',
        'opname:approved',
        'opname:rejected',
        'opname:returned',
        'inventory:updated',
        'approval:updated'
      ],
      () => loadDashboardMetrics(),
      { debounceMs: 250 }
    );
    window.OSTOCK_REALTIME.onReconnect(() => loadDashboardMetrics());
  }
});

