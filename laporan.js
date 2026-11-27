/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - LAPORAN STOK OPNAME CONTROLLER
 * Filter Management, 5 Stat Cards, Dynamic Pagination, Export & Print
 * =============================================================================
 */

document.addEventListener('DOMContentLoaded', () => {
  'use strict';

  // Determine API base URL dynamically (matches origin host so cookies stay aligned)
  const DEV_STATIC_PORTS = ['5500', '5501', '5502', '8080', '5173'];
  const API_HOST = window.location.hostname === 'localhost' ? 'localhost' : '127.0.0.1';
  const API_BASE =
    window.location.protocol.startsWith('http') &&
    !DEV_STATIC_PORTS.includes(window.location.port)
      ? `${window.location.origin}/api`
      : `http://${API_HOST}:3000/api`;

  // Layout & Navigation Elements
  const appLayout = document.getElementById('appLayout');
  const sidebarDrawer = document.getElementById('sidebarDrawer');
  const sidebarOverlay = document.getElementById('sidebarOverlay');
  const hamburgerBtn = document.getElementById('hamburgerBtn');
  const sidebarCloseBtn = document.getElementById('sidebarCloseBtn');
  const userProfileBtn = document.getElementById('userProfileBtn');
  const userDropdown = document.getElementById('userDropdown');
  const notificationBtn = document.getElementById('notificationBtn');
  const notificationDropdown = document.getElementById('notificationDropdown');
  const logoutBtn = document.getElementById('logoutBtn');

  // User Profile Display Elements
  const navUserName = document.getElementById('navUserName');
  const navUserRole = document.getElementById('navUserRole');
  const dropdownUserFullname = document.getElementById('dropdownUserFullname');
  const dropdownUserEmail = document.getElementById('dropdownUserEmail');

  // Filter Elements
  const filterPeriode = document.getElementById('filterPeriode');
  const filterGudang = document.getElementById('filterGudang');
  const filterSearch = document.getElementById('filterSearch');

  // Action Buttons
  const btnExportExcel = document.getElementById('btnExportExcel');
  const btnPrintReport = document.getElementById('btnPrintReport');
  const btnAddItem = document.getElementById('btnAddItem');

  // Summary Stat Elements
  const statTotalItem = document.getElementById('statTotalItem');
  const statSesuai = document.getElementById('statSesuai');
  const statKurang = document.getElementById('statKurang');
  const statLebih = document.getElementById('statLebih');
  const statTotalSelisih = document.getElementById('statTotalSelisih');

  // Table & Pagination Elements
  const tableBody = document.getElementById('laporanTableBody');
  const paginationInfo = document.getElementById('paginationInfo');
  const paginationControls = document.getElementById('paginationControls');

  // Modal Elements
  const modalBackdrop = document.getElementById('modalBackdrop');
  const modalTitle = document.getElementById('modalTitle');
  const modalBody = document.getElementById('modalBody');
  const modalCloseBtn = document.getElementById('modalCloseBtn');
  const modalCancelBtn = document.getElementById('modalCancelBtn');
  const modalSubmitBtn = document.getElementById('modalSubmitBtn');
  const toastContainer = document.getElementById('toastContainer');

  /* =========================================================================
     1. MOCK DATASET (128 Total Items matching Figma screenshot Page 1)
     ========================================================================= */
let reportItems = [];
  let currentPage = 1;
  const itemsPerPage = 10;
  let activeFilterGudang = 'all';
  let activeSearchQuery = '';
  let activePeriod = '';
  let totalReportItems = 0;
  let totalPages = 1;

  /* =========================================================================
     2. SESSION & USER AUTHENTICATION CHECK
     ========================================================================= */
  async function loadUserSession() {
    try {
      const response = await fetch(`${API_BASE}/auth/me`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include'
      });

      if (response.ok) {
        const data = await response.json();
        if (data.authenticated && data.user) {
          if (data.user.must_change_password) {
            window.location.replace('change-password.html');
            return;
          }
          applyUserData(data.user);
          return;
        }
      }
      applyDefaultFallbackUser();
    } catch (err) {
      applyDefaultFallbackUser();
    }
  }

  function applyUserData(user) {
    const displayName = user.name || user.username || 'Haffiz Putra';
    const roleCapitalized = user.role ? (user.role.charAt(0).toUpperCase() + user.role.slice(1)) : 'Admin';
    const email = user.email || 'admin@adityacreatives.co.id';
    const navManageUserItem = document.getElementById('navManageUserItem');

    const normalizedRole = String(user.role || '').trim().toLowerCase();
    if (navManageUserItem) {
      navManageUserItem.style.display = normalizedRole === 'admin' ? 'block' : 'none';
    }
    if (navUserName) navUserName.textContent = displayName;
    if (navUserRole) navUserRole.textContent = roleCapitalized;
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
     3. FIXED PUSH SIDEBAR & DROPDOWN LOGIC (Delegated to Unified window.OSTOCK_SIDEBAR)
     ========================================================================= */
  function openSidebar() {
    if (window.OSTOCK_SIDEBAR) window.OSTOCK_SIDEBAR.open();
  }

  function closeSidebar() {
    if (window.OSTOCK_SIDEBAR) window.OSTOCK_SIDEBAR.close();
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

  // Logout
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
        console.warn('[ACM Laporan] Logout API error:', err);
      } finally {
        showToast('Berhasil keluar dari akun.', 'info');
        setTimeout(() => {
          window.location.href = 'index.html';
        }, 600);
      }
    });
  }

  // Escape key listener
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

  // Resize listener
  window.addEventListener('resize', () => {
    if (window.innerWidth > 768) {
      if (sidebarOverlay) sidebarOverlay.classList.remove('is-open');
      document.body.style.overflow = '';
    }
  });

  /* =========================================================================
     4. TABLE RENDERING & API FETCHING
     ========================================================================= */
  async function loadWarehouses() {
    try {
      const res = await fetch(`${API_BASE}/warehouses`, { credentials: 'include' });
      if (!res.ok) return;
      const data = await res.json();
      const list = Array.isArray(data) ? data : (data.warehouses || data.data || []);
      if (filterGudang) {
        filterGudang.innerHTML = '<option value="all">Semua Gudang</option>';
        list.forEach(w => {
          const opt = document.createElement('option');
          opt.value = w.id;
          opt.textContent = w.name;
          filterGudang.appendChild(opt);
        });
      }
    } catch (err) {
      console.warn('Gagal memuat gudang di laporan:', err);
    }
  }

  async function fetchReportData() {
    try {
      const params = new URLSearchParams({
        page: currentPage,
        limit: itemsPerPage
      });
      if (activeFilterGudang && activeFilterGudang !== 'all') {
        params.append('warehouse_id', activeFilterGudang);
      }
      if (activeSearchQuery) {
        params.append('search', activeSearchQuery);
      }
      if (activePeriod && activePeriod !== 'all') {
        params.append('period', activePeriod);
      }

      const res = await fetch(`${API_BASE}/reports/opname?${params.toString()}`, {
        credentials: 'include'
      });
      if (!res.ok) throw new Error('Network error');
      const data = await res.json();

      reportItems = data.items || [];
      if (data.pagination) {
        totalReportItems = data.pagination.total;
        totalPages = data.pagination.totalPages;
      } else {
        totalReportItems = reportItems.length;
        totalPages = 1;
      }

      if (data.summary) {
        if (statTotalItem) statTotalItem.textContent = (data.summary.total_items || data.summary.total || 0).toLocaleString('id-ID');
        if (statSesuai) statSesuai.textContent = (data.summary.sesuai || 0).toLocaleString('id-ID');
        if (statKurang) statKurang.textContent = (data.summary.kurang || 0).toLocaleString('id-ID');
        if (statLebih) statLebih.textContent = (data.summary.lebih || 0).toLocaleString('id-ID');
        if (statTotalSelisih) statTotalSelisih.textContent = (data.summary.total_selisih || 0).toLocaleString('id-ID');
      }

      renderTable();
    } catch (err) {
      console.error('Error fetching report data:', err);
      showToast('Gagal memuat data laporan stock opname.', 'error');
    }
  }

  function renderTable() {
    const totalItems = totalReportItems;
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = Math.min(startIndex + reportItems.length, totalItems);

    if (tableBody) {
      if (reportItems.length === 0) {
        tableBody.innerHTML = `
          <tr>
            <td colspan="8" class="table-empty-state">
              Tidak ada data yang sesuai dengan filter atau kata kunci pencarian.
            </td>
          </tr>
        `;
      } else {
        tableBody.innerHTML = reportItems.map((item, idx) => {
          const rowNo = startIndex + idx + 1;
          const unit = item.unit_code || item.unit || 'pcs';
          const isUnexamined = item.physical_qty === null || item.physical_qty === undefined;
          const diffNum = isUnexamined ? null : Number(item.discrepancy_qty);

          let selisihHtml = '<span class="val-diff diff-dash">-</span>';
          if (!isUnexamined) {
            if (diffNum < 0) {
              selisihHtml = `<span class="val-diff diff-negative">${diffNum} ${unit}</span>`;
            } else if (diffNum > 0) {
              selisihHtml = `<span class="val-diff diff-positive">+${diffNum} ${unit}</span>`;
            } else {
              selisihHtml = `<span class="val-diff diff-positive">0 ${unit}</span>`;
            }
          }

          let badgeClass = 'badge-sesuai';
          let badgeLabel = 'Sesuai';
          if (isUnexamined) {
            badgeClass = 'badge-uninspected';
            badgeLabel = 'Tidak Diperiksa';
          } else if (diffNum < 0) {
            badgeClass = 'badge-kurang';
            badgeLabel = 'Kurang';
          } else if (diffNum > 0) {
            badgeClass = 'badge-lebih';
            badgeLabel = 'Lebih';
          }

          const sistemStr = `${item.system_qty} ${unit}`;
          const fisikStr = isUnexamined ? '-' : `${item.physical_qty} ${unit}`;

          return `
            <tr>
              <td class="td-no">${rowNo}</td>
              <td class="td-kode">${escapeHtml(item.item_code)}</td>
              <td class="td-nama">${escapeHtml(item.item_name)}</td>
              <td class="td-gudang">${escapeHtml(item.warehouse_name || '-')}</td>
              <td class="td-sistem">${sistemStr}</td>
              <td class="td-fisik">${fisikStr}</td>
              <td class="td-selisih">${selisihHtml}</td>
              <td class="td-keterangan">
                <span class="badge ${badgeClass}">${badgeLabel}</span>
              </td>
            </tr>
          `;
        }).join('');
      }
    }

    if (paginationInfo) {
      if (totalItems === 0) {
        paginationInfo.textContent = 'Menampilkan 0 data';
      } else {
        paginationInfo.textContent = `Menampilkan ${startIndex + 1}–${endIndex} dari ${totalItems} data`;
      }
    }

    renderPaginationControls(totalPages);
  }

  function renderPaginationControls(pages) {
    if (!paginationControls) return;
    if (pages <= 1) {
      paginationControls.innerHTML = '';
      return;
    }

    let html = `
      <button type="button" class="page-btn prev-btn" ${currentPage === 1 ? 'disabled' : ''} aria-label="Halaman Sebelumnya">
        &lt;
      </button>
    `;

    for (let p = 1; p <= pages; p++) {
      html += `<button type="button" class="page-btn ${p === currentPage ? 'active' : ''}" data-page="${p}">${p}</button>`;
    }

    html += `
      <button type="button" class="page-btn next-btn" ${currentPage === pages ? 'disabled' : ''} aria-label="Halaman Berikutnya">
        &gt;
      </button>
    `;

    paginationControls.innerHTML = html;

    paginationControls.querySelectorAll('.page-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const target = e.currentTarget;
        if (target.disabled) return;

        if (target.classList.contains('prev-btn')) {
          if (currentPage > 1) {
            currentPage--;
            fetchReportData();
          }
        } else if (target.classList.contains('next-btn')) {
          if (currentPage < pages) {
            currentPage++;
            fetchReportData();
          }
        } else if (target.dataset.page) {
          currentPage = parseInt(target.dataset.page, 10);
          fetchReportData();
        }
      });
    });
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, m => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[m]));
  }

  /* =========================================================================
     5. FILTER LISTENERS
     ========================================================================= */
  let searchTimer = null;
  if (filterGudang) {
    filterGudang.addEventListener('change', (e) => {
      activeFilterGudang = e.target.value;
      currentPage = 1;
      fetchReportData();
    });
  }

  if (filterSearch) {
    filterSearch.addEventListener('input', (e) => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        activeSearchQuery = e.target.value;
        currentPage = 1;
        fetchReportData();
      }, 300);
    });
  }

  if (filterPeriode) {
    filterPeriode.addEventListener('change', (e) => {
      activePeriod = e.target.value;
      currentPage = 1;
      fetchReportData();
    });
  }

  /* =========================================================================
     6. ACTIONS: EXPORT EXCEL, CETAK, + TAMBAHKAN
     ========================================================================= */
  // Export to Excel via backend reportService
  if (btnExportExcel) {
    btnExportExcel.addEventListener('click', () => {
      const params = new URLSearchParams();
      if (activeFilterGudang && activeFilterGudang !== 'all') {
        params.append('warehouse_id', activeFilterGudang);
      }
      if (activeSearchQuery) {
        params.append('search', activeSearchQuery);
      }
      if (activePeriod && activePeriod !== 'all') {
        params.append('period', activePeriod);
      }
      window.location.href = `${API_BASE}/reports/opname/export?${params.toString()}`;
    });
  }

  // Print Report
  if (btnPrintReport) {
    btnPrintReport.addEventListener('click', () => {
      window.print();
    });
  }

  // Add Item Modal
  if (btnAddItem) {
    btnAddItem.addEventListener('click', () => {
      openModal(
        'Tambahkan Item Stok Opname',
        `
        <div style="display: flex; flex-direction: column; gap: 14px;">
          <p style="color: #64748B; font-size: 13px;">
            Masukkan rincian item barang baru ke dalam daftar pemeriksaan stok opname:
          </p>
          <div style="display: flex; flex-direction: column; gap: 6px;">
            <label style="font-weight: 600; font-size: 12px; color: #1E293B;">Kode Barang</label>
            <input type="text" id="inputNewKode" placeholder="Contoh: BRG025" style="padding: 8px 12px; border: 1px solid #CBD5E1; border-radius: 6px; font-size: 13px;">
          </div>
          <div style="display: flex; flex-direction: column; gap: 6px;">
            <label style="font-weight: 600; font-size: 12px; color: #1E293B;">Nama Barang</label>
            <input type="text" id="inputNewNama" placeholder="Contoh: Mouse Wireless Logitech M330" style="padding: 8px 12px; border: 1px solid #CBD5E1; border-radius: 6px; font-size: 13px;">
          </div>
          <div style="display: flex; flex-direction: column; gap: 6px;">
            <label style="font-weight: 600; font-size: 12px; color: #1E293B;">Lokasi Gudang</label>
            <select id="inputNewGudang" style="padding: 8px 12px; border: 1px solid #CBD5E1; border-radius: 6px; font-size: 13px;">
              <option value="Gudang Utama">Gudang Utama</option>
              <option value="Gudang Bahan Baku">Gudang Bahan Baku</option>
              <option value="Gudang Sparepart">Gudang Sparepart</option>
            </select>
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
            <div style="display: flex; flex-direction: column; gap: 6px;">
              <label style="font-weight: 600; font-size: 12px; color: #1E293B;">Stok Sistem</label>
              <input type="number" id="inputNewSistem" placeholder="0" min="0" style="padding: 8px 12px; border: 1px solid #CBD5E1; border-radius: 6px; font-size: 13px;">
            </div>
            <div style="display: flex; flex-direction: column; gap: 6px;">
              <label style="font-weight: 600; font-size: 12px; color: #1E293B;">Stok Fisik</label>
              <input type="number" id="inputNewFisik" placeholder="0" min="0" style="padding: 8px 12px; border: 1px solid #CBD5E1; border-radius: 6px; font-size: 13px;">
            </div>
          </div>
        </div>
        `
      );
    });
  }

  /* =========================================================================
     7. MODAL CONTROLS & TOAST HELPER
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
  if (modalCancelBtn) modalCancelBtn.addEventListener('click', closeModal);
  if (modalBackdrop) {
    modalBackdrop.addEventListener('click', (e) => {
      if (e.target === modalBackdrop) closeModal();
    });
  }

  if (modalSubmitBtn) {
    modalSubmitBtn.addEventListener('click', () => {
      const kodeEl = document.getElementById('inputNewKode');
      const namaEl = document.getElementById('inputNewNama');
      const gudangEl = document.getElementById('inputNewGudang');
      const sistemEl = document.getElementById('inputNewSistem');
      const fisikEl = document.getElementById('inputNewFisik');

      if (!kodeEl || !namaEl || !kodeEl.value.trim() || !namaEl.value.trim()) {
        showToast('Harap lengkapi Kode Barang dan Nama Barang.', 'error');
        return;
      }

      const sistem = parseInt(sistemEl?.value || '0', 10);
      const fisik = parseInt(fisikEl?.value || '0', 10);
      const selisih = fisik - sistem;
      let ket = 'Sesuai';
      if (selisih < 0) ket = 'Kurang';
      else if (selisih > 0) ket = 'Lebih';

      const newItem = {
        no: fullDataset.length + 1,
        kode: kodeEl.value.trim(),
        nama: namaEl.value.trim(),
        gudang: gudangEl?.value || 'Gudang Utama',
        sistem: sistem,
        fisik: fisik,
        selisih: selisih,
        ket: ket
      };

      fullDataset.unshift(newItem);
      // Re-index row numbers
      fullDataset.forEach((item, idx) => item.no = idx + 1);

      closeModal();
      showToast(`Item ${newItem.kode} berhasil ditambahkan ke daftar.`, 'success');
      currentPage = 1;
      renderTable();
    });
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
    }, 3000);
  }

  // Initialize
  loadUserSession();
  renderTable();

  if (window.OSTOCK_REALTIME) {
    window.OSTOCK_REALTIME.subscribe(
      ['report:updated', 'opname:approved'],
      () => fetchReportData(),
      { debounceMs: 250 }
    );
    window.OSTOCK_REALTIME.onReconnect(() => fetchReportData());
  }
});

