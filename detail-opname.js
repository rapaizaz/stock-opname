/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - DETAIL STOCK OPNAME CONTROLLER
 * Real-time API Integration, Role-Based Access Control, Filter, Search,
 * Pagination, Multi-Area Rack Display, Mixed Units, and Excel Export
 * =============================================================================
 */

document.addEventListener('DOMContentLoaded', () => {
  'use strict';

  const apiConfig = window.OSTOCK_API_CONFIG;
  const apiFetch = apiConfig && typeof apiConfig.apiFetch === 'function'
    ? apiConfig.apiFetch
    : async (url, opts) => {
        const res = await fetch(url, opts);
        return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) };
      };

  // State Management
  let currentSession = null;
  let allItems = [];
  let filteredItems = [];
  let currentUser = null;
  let userRole = 'operator'; // 'admin' | 'operator' | 'pimpinan'
  let currentPage = 1;
  const rowsPerPage = 8; // Matching Figma reference (8 items per page: 120 total -> 15 pages)
  let activeTab = 'rincian'; // 'rincian' | 'catatan'

  // DOM Elements - Navigation & Header
  const btnBackToList = document.getElementById('btnBackToList');
  const headerOpnameSubtitle = document.getElementById('headerOpnameSubtitle');
  const opnameStatusBadge = document.getElementById('opnameStatusBadge');
  const opnameStatusText = document.getElementById('opnameStatusText');

  // DOM Elements - Informasi Kegiatan Card
  const infoNamaKegiatan = document.getElementById('infoNamaKegiatan');
  const infoGudang = document.getElementById('infoGudang');
  const infoAreaRak = document.getElementById('infoAreaRak');
  const infoTanggal = document.getElementById('infoTanggal');
  const infoOperator = document.getElementById('infoOperator');

  // DOM Elements - Ringkasan Hasil Stat Cards
  const statBarangDiperiksa = document.getElementById('statBarangDiperiksa');
  const statBarangSesuai = document.getElementById('statBarangSesuai');
  const statBarangSelisih = document.getElementById('statBarangSelisih');
  const statBelumDiperiksa = document.getElementById('statBelumDiperiksa');

  // DOM Elements - Tabs
  const tabRincianBarang = document.getElementById('tabRincianBarang');
  const tabCatatanOperator = document.getElementById('tabCatatanOperator');
  const tabContentRincian = document.getElementById('tabContentRincian');
  const tabContentCatatan = document.getElementById('tabContentCatatan');

  // DOM Elements - Filters & Toolbar
  const opnameSearchInput = document.getElementById('opnameSearchInput');
  const filterKlasifikasi = document.getElementById('filterKlasifikasi');
  const filterStatus = document.getElementById('filterStatus');
  const btnExportExcel = document.getElementById('btnExportExcel');

  // DOM Elements - Table & Pagination
  const tableBody = document.getElementById('opnameTableBody');
  const tableEmptyState = document.getElementById('tableEmptyState');
  const btnResetFilter = document.getElementById('btnResetFilter');
  const paginationSummary = document.getElementById('paginationSummary');
  const paginationControls = document.getElementById('paginationControls');

  // DOM Elements - Catatan Operator Tab
  const catatanGeneralText = document.getElementById('catatanGeneralText');
  const catatanPicName = document.getElementById('catatanPicName');
  const catatanDateVal = document.getElementById('catatanDateVal');
  const catatanTotalSelisihCount = document.getElementById('catatanTotalSelisihCount');
  const catatanItemBadge = document.getElementById('catatanItemBadge');
  const operatorNotesTableBody = document.getElementById('operatorNotesTableBody');

  // DOM Elements - Modal Edit Physical Count
  const modalBackdrop = document.getElementById('opnameModalBackdrop');
  const modalCloseBtn = document.getElementById('modalCloseBtn');
  const modalCancelBtn = document.getElementById('modalCancelBtn');
  const modalForm = document.getElementById('opnameForm');
  const modalSubmitBtn = document.getElementById('modalSubmitBtn');
  const modalItemId = document.getElementById('modalItemId');
  const modalAreaId = document.getElementById('modalAreaId');
  const modalItemName = document.getElementById('modalItemName');
  const modalItemCode = document.getElementById('modalItemCode');
  const modalItemClassVar = document.getElementById('modalItemClassVar');
  const modalItemLocation = document.getElementById('modalItemLocation');
  const modalSystemQty = document.getElementById('modalSystemQty');
  const modalUnitLabel = document.getElementById('modalUnitLabel');
  const inputFisik = document.getElementById('inputFisik');
  const modalDiffPreview = document.getElementById('modalDiffPreview');
  const inputKeterangan = document.getElementById('inputKeterangan');
  const toastContainer = document.getElementById('toastContainer');

  // Submit Approval & Barcode Elements
  const btnSubmitApproval = document.getElementById('btnSubmitApproval');
  const btnScanBarcode = document.getElementById('btnScanBarcode');
  const barcodeLookupBackdrop = document.getElementById('barcodeLookupBackdrop');
  const barcodeLookupCloseBtn = document.getElementById('barcodeLookupCloseBtn');
  const barcodeLookupScannerHost = document.getElementById('barcodeLookupScannerHost');
  let barcodeScannerInstance = null;

  // Sidebar elements
  const appLayout = document.getElementById('appLayout');
  const sidebarDrawer = document.getElementById('sidebarDrawer');
  const sidebarOverlay = document.getElementById('sidebarOverlay');
  const hamburgerBtn = document.getElementById('hamburgerBtn');
  const sidebarCloseBtn = document.getElementById('sidebarCloseBtn');

  // Active editing item buffer
  let currentEditingItem = null;

  /* =========================================================================
     1. TOAST NOTIFICATION UTILITY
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
    }, 3500);
  }

  /* =========================================================================
     2. FORMATTING HELPERS
     ========================================================================= */
  const INDO_MONTHS = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];

  function formatIndoDate(dateStr) {
    if (!dateStr) return '-';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      const day = d.getDate();
      const month = INDO_MONTHS[d.getMonth()];
      const year = d.getFullYear();
      return `${day} ${month} ${year}`;
    } catch (_e) {
      return dateStr;
    }
  }

  function formatQuantity(val) {
    if (val === null || val === undefined) return '-';
    const num = Number(val);
    if (isNaN(num)) return String(val);
    if (Number.isInteger(num)) return num.toLocaleString('id-ID');
    return num.toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: 3 });
  }

  function getUnitLabel(item) {
    if (!item) return 'pcs';
    const raw = String(item.unit_code || item.unit || 'pcs').trim();
    if (raw.toUpperCase() === 'L') return 'L';
    return raw.toLowerCase();
  }

  function getClassificationBadge(code, name) {
    let cls = 'RM';
    if (code && typeof code === 'string') {
      const c = code.toUpperCase();
      if (c === 'RM' || c.startsWith('RM-') || c.startsWith('RM')) cls = 'RM';
      else if (c === 'WIP' || c.startsWith('WIP-') || c.startsWith('WIP')) cls = 'WIP';
      else if (c === 'FG' || c.startsWith('FG-') || c.startsWith('FG')) cls = 'FG';
      else if (c === 'NG' || c.startsWith('NG-') || c.startsWith('NG')) cls = 'NG';
    }
    return `<span class="badge-classification badge-${cls.toLowerCase()}">${cls}</span>`;
  }

  /* =========================================================================
     3. ROLE & PERMISSIONS CHECK
     ========================================================================= */
  async function resolveCurrentUser() {
    try {
      const meRes = await apiFetch('/auth/me');
      if (meRes.ok && meRes.data && meRes.data.user) {
        currentUser = meRes.data.user;
        if (currentUser.must_change_password) {
          window.location.replace('change-password.html');
          return;
        }
        userRole = String(currentUser.role || 'operator').toLowerCase();
      } else {
        const profRes = await apiFetch('/profile');
        if (profRes.ok && profRes.data && profRes.data.user) {
          currentUser = profRes.data.user;
          if (currentUser.must_change_password) {
            window.location.replace('change-password.html');
            return;
          }
          userRole = String(currentUser.role || 'operator').toLowerCase();
        }
      }
    } catch (_err) {
      userRole = 'operator';
    }

    // Role-based sidebar menu visibility
    const navManageUserItem = document.getElementById('navManageUserItem');
    const navPersetujuanItem = document.getElementById('navPersetujuanItem');
    if (navManageUserItem) {
      navManageUserItem.style.display = userRole === 'admin' ? 'block' : 'none';
    }
    if (navPersetujuanItem) {
      navPersetujuanItem.style.display = userRole === 'pimpinan' ? 'block' : 'none';
    }
  }

  function canOperatorEdit() {
    // Only Operator can edit counts, and only when session status is editable
    if (userRole !== 'operator') return false;
    if (!currentSession) return false;
    const s = String(currentSession.status || '').toLowerCase();
    return s === 'draft' || s === 'in_progress' || s === 'rejected';
  }

  /* =========================================================================
     4. DATA FETCHING: SESSION DETAIL
     ========================================================================= */
  function getQuerySessionId() {
    const params = new URLSearchParams(window.location.search);
    return params.get('id') || null;
  }

  async function loadSessionDetail() {
    let sessionId = getQuerySessionId();

    // If no ID in URL, find latest or default to session 1
    if (!sessionId) {
      try {
        const listRes = await apiFetch('/opname/sessions?limit=1');
        if (listRes.ok && listRes.data && listRes.data.sessions && listRes.data.sessions.length > 0) {
          sessionId = listRes.data.sessions[0].id;
        } else {
          sessionId = 1;
        }
      } catch (_e) {
        sessionId = 1;
      }
    }

    try {
      const res = await apiFetch(`/opname/sessions/${sessionId}`);
      if (!res.ok || !res.data || !res.data.session) {
        showToast('Gagal memuat detail sesi stock opname.', 'error');
        return;
      }

      currentSession = res.data.session;
      allItems = res.data.items || [];
      if (window.OSTOCK_REALTIME && currentSession.id) {
        window.OSTOCK_REALTIME.joinOpnameSession(currentSession.id);
      }
      renderSessionOverview();
      applyFilters();
      renderCatatanOperatorTab();
    } catch (err) {
      console.error('Error fetching opname session:', err);
      showToast('Koneksi server gagal saat memuat data opname.', 'error');
    }
  }

  /* =========================================================================
     5. RENDER OVERVIEW: HEADER & STAT CARDS
     ========================================================================= */
  function renderSessionOverview() {
    if (!currentSession) return;

    // Header info
    if (headerOpnameSubtitle) {
      headerOpnameSubtitle.textContent = `${currentSession.title} ${currentSession.period_label || ''}`.trim();
    }

    // Status Badge
    if (opnameStatusBadge && opnameStatusText) {
      const rawStatus = String(currentSession.status || 'draft').toLowerCase();
      opnameStatusBadge.className = 'status-pill';

      if (rawStatus === 'approved') {
        opnameStatusBadge.classList.add('status-approved');
        opnameStatusText.textContent = 'Selesai / Disetujui';
      } else if (rawStatus === 'rejected') {
        opnameStatusBadge.classList.add('status-rejected');
        opnameStatusText.textContent = 'Ditolak';
      } else if (rawStatus === 'pending_approval') {
        opnameStatusBadge.classList.add('status-pending');
        opnameStatusText.textContent = 'Menunggu Persetujuan';
      } else if (rawStatus === 'in_progress') {
        opnameStatusBadge.classList.add('status-in_progress');
        opnameStatusText.textContent = 'Sedang Berjalan';
      } else {
        opnameStatusBadge.classList.add('status-draft');
        opnameStatusText.textContent = 'Draft';
      }
    }

    // Left Card: Informasi Kegiatan
    if (infoNamaKegiatan) infoNamaKegiatan.textContent = currentSession.title || '-';
    if (infoGudang) infoGudang.textContent = currentSession.warehouse_name || 'Gudang Utama';
    if (infoAreaRak) {
      const areas = currentSession.covered_areas;
      if (Array.isArray(areas) && areas.length > 0) {
        const sorted = [...areas].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        infoAreaRak.textContent = sorted.slice(0, 3).join(', ') + (sorted.length > 3 ? `, +${sorted.length - 3} rak lainnya` : '');
      } else {
        infoAreaRak.textContent = currentSession.covered_areas_label || 'Rak A1, Rak A2, Rak B1';
      }
    }
    if (infoTanggal) {
      infoTanggal.textContent = formatIndoDate(currentSession.opname_date || currentSession.created_at);
    }
    if (infoOperator) {
      const picName = currentSession.pic_operator || currentSession.submitted_by_name || 'Rizki Pratama';
      const extraMembers = Array.isArray(currentSession.team_members)
        ? currentSession.team_members
            .filter((m) => String(m.role_in_team || '').toLowerCase() === 'member' && m.name)
            .map((m) => m.name)
        : [];
      infoOperator.textContent = extraMembers.length > 0
        ? `${picName} (Tim: ${extraMembers.join(', ')})`
        : picName;
    }

    // Right Card: 4 Stat Cards
    const summary = currentSession.summary || {};
    const totalItems = Number(summary.total !== undefined ? summary.total : allItems.length);
    const examined = Number(summary.examined !== undefined ? summary.examined : allItems.filter(i => i.physical_qty !== null).length);
    const matched = Number(summary.matched !== undefined ? summary.matched : allItems.filter(i => i.physical_qty !== null && Number(i.discrepancy_qty) === 0).length);
    const discrepancy = Number(summary.discrepancy !== undefined ? summary.discrepancy : allItems.filter(i => i.physical_qty !== null && Number(i.discrepancy_qty) !== 0).length);
    const unexamined = Number(summary.unexamined !== undefined ? summary.unexamined : allItems.filter(i => i.physical_qty === null).length);

    if (statBarangDiperiksa) statBarangDiperiksa.textContent = formatQuantity(examined || totalItems);
    if (statBarangSesuai) statBarangSesuai.textContent = formatQuantity(matched);
    if (statBarangSelisih) statBarangSelisih.textContent = formatQuantity(discrepancy);
    if (statBelumDiperiksa) statBelumDiperiksa.textContent = formatQuantity(unexamined);

    // Toggle Submit for Approval Button
    if (btnSubmitApproval) {
      if (canOperatorEdit()) {
        btnSubmitApproval.style.display = 'inline-flex';
      } else {
        btnSubmitApproval.style.display = 'none';
      }
    }

    // Display start button when session is still draft (dijadwalkan) for Operator
    const existingStartBanner = document.getElementById('opnameStartBanner');
    if (String(currentSession.status || '').toLowerCase() === 'draft' && canOperatorEdit()) {
      if (!existingStartBanner) {
        const startBanner = document.createElement('div');
        startBanner.id = 'opnameStartBanner';
        startBanner.style.cssText = 'background: #EFF6FF; border: 1px solid #BFDBFE; border-left: 4px solid #0066FF; border-radius: 8px; padding: 12px 16px; margin-bottom: 18px; color: #1E3A8A; font-size: 13px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;';
        startBanner.innerHTML = `<div><strong>Kegiatan Dijadwalkan:</strong> Klik tombol Mulai Pemeriksaan untuk memulai pencatatan stok fisik, atau langsung edit/scan item di bawah.</div><button type="button" class="btn-primary" id="btnStartOpnameSession" style="padding: 7px 14px; font-size: 13px;">Mulai Pemeriksaan</button>`;
        const overviewSection = document.querySelector('.detail-overview-grid');
        if (overviewSection && overviewSection.parentNode) {
          overviewSection.parentNode.insertBefore(startBanner, overviewSection);
        }
        const startBtn = document.getElementById('btnStartOpnameSession');
        if (startBtn) {
          startBtn.addEventListener('click', async () => {
            startBtn.disabled = true;
            startBtn.textContent = 'Memulai...';
            try {
              const res = await apiFetch(`/opname/sessions/${currentSession.id}/start`, { method: 'POST', body: {} });
              if (res.ok) {
                showToast('Pemeriksaan stock opname dimulai.', 'success');
                await loadSessionDetail();
              } else {
                showToast((res.data && res.data.message) || 'Gagal memulai kegiatan.', 'error');
              }
            } catch (_e) {
              showToast('Koneksi server gagal.', 'error');
            }
          });
        }
      }
    } else if (existingStartBanner) {
      existingStartBanner.remove();
    }

    // Display rejection banner if session was rejected
    const existingRejectionBanner = document.getElementById('opnameRejectionBanner');
    if (String(currentSession.status || '').toLowerCase() === 'rejected' && currentSession.rejection_reason) {
      if (!existingRejectionBanner) {
        const banner = document.createElement('div');
        banner.id = 'opnameRejectionBanner';
        banner.style.cssText = 'background: #FEF2F2; border: 1px solid #FECACA; border-left: 4px solid #EF4444; border-radius: 8px; padding: 12px 16px; margin-bottom: 18px; color: #991B1B; font-size: 13px; line-height: 1.5; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;';
        banner.innerHTML = `<div><strong>Kegiatan Ditolak oleh Pimpinan:</strong> ${escapeHtml(currentSession.rejection_reason)}<br><span style="color: #64748b; font-size: 12px;">Silakan perbaiki catatan stok fisik di bawah, kemudian ajukan kembali hasil kegiatan.</span></div>${canOperatorEdit() ? '<button type="button" class="btn-primary" id="btnReopenOpnameSession" style="padding: 7px 14px; font-size: 13px; background: #DC2626;">Revisi & Lanjutkan</button>' : ''}`;
        const overviewSection = document.querySelector('.detail-overview-grid');
        if (overviewSection && overviewSection.parentNode) {
          overviewSection.parentNode.insertBefore(banner, overviewSection);
        }
        const reopenBtn = document.getElementById('btnReopenOpnameSession');
        if (reopenBtn) {
          reopenBtn.addEventListener('click', async () => {
            reopenBtn.disabled = true;
            reopenBtn.textContent = 'Membuka...';
            try {
              const res = await apiFetch(`/opname/sessions/${currentSession.id}/reopen`, { method: 'POST', body: {} });
              if (res.ok) {
                showToast('Kegiatan dibuka kembali untuk revisi.', 'info');
                await loadSessionDetail();
              } else {
                showToast((res.data && res.data.message) || 'Gagal membuka kembali kegiatan.', 'error');
              }
            } catch (_e) {
              showToast('Koneksi server gagal.', 'error');
            }
          });
        }
      }
    } else if (existingRejectionBanner) {
      existingRejectionBanner.remove();
    }

    // Display conflict reconciliation banner when live inventory version differs from snapshot
    const existingConflictBanner = document.getElementById('opnameConflictBanner');
    const conflictedItems = allItems.filter((it) =>
      it.live_balance_version !== null &&
      it.live_balance_version !== undefined &&
      it.balance_version_snapshot !== null &&
      it.balance_version_snapshot !== undefined &&
      Number(it.live_balance_version) !== Number(it.balance_version_snapshot)
    );
    if (conflictedItems.length > 0 && canOperatorEdit()) {
      const summaryList = conflictedItems
        .slice(0, 5)
        .map((c) => `${escapeHtml(c.item_code)} (v${c.balance_version_snapshot} -> v${c.live_balance_version}, stok ${formatQuantity(c.system_qty)} -> ${formatQuantity(c.live_balance_qty)})`)
        .join('; ');
      const extraNote = conflictedItems.length > 5 ? ` (+${conflictedItems.length - 5} lainnya)` : '';
      const bannerEl = existingConflictBanner || document.createElement('div');
      bannerEl.id = 'opnameConflictBanner';
      bannerEl.style.cssText = 'background: #FFFBEB; border: 1px solid #FDE68A; border-left: 4px solid #F59E0B; border-radius: 8px; padding: 12px 16px; margin-bottom: 18px; color: #92400E; font-size: 13px; line-height: 1.5; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;';
      bannerEl.innerHTML = `<div><strong>Perubahan Saldo Gudang Terdeteksi (${conflictedItems.length} barang):</strong> ${summaryList}${extraNote}<br><span style="color: #78350F; font-size: 12px;">Sinkronkan snapshot dengan saldo gudang terkini lalu periksa ulang stok fisik sebelum mengajukan persetujuan.</span></div><button type="button" class="btn-primary" id="btnReconcileOpname" style="padding: 7px 14px; font-size: 13px; background: #D97706;">Sinkronkan Snapshot</button>`;
      if (!existingConflictBanner) {
        const overviewSection = document.querySelector('.detail-overview-grid');
        if (overviewSection && overviewSection.parentNode) {
          overviewSection.parentNode.insertBefore(bannerEl, overviewSection);
        }
      }
      const reconcileBtn = document.getElementById('btnReconcileOpname');
      if (reconcileBtn) {
        reconcileBtn.addEventListener('click', async () => {
          reconcileBtn.disabled = true;
          reconcileBtn.textContent = 'Menyinkronkan...';
          try {
            const res = await apiFetch(`/opname/sessions/${currentSession.id}/reconcile`, {
              method: 'POST',
              body: { items: conflictedItems.map((c) => ({ item_id: c.item_id, warehouse_area_id: c.warehouse_area_id })) }
            });
            if (res.ok) {
              showToast((res.data && res.data.message) || 'Snapshot berhasil disinkronkan.', 'success');
              await loadSessionDetail();
            } else {
              showToast((res.data && res.data.message) || 'Gagal menyinkronkan snapshot.', 'error');
            }
          } catch (_e) {
            showToast('Koneksi server gagal.', 'error');
          }
        });
      }
    } else if (existingConflictBanner) {
      existingConflictBanner.remove();
    }
  }

  /* =========================================================================
     6. FILTERING & SEARCH
     ========================================================================= */
  function applyFilters() {
    const searchQuery = (opnameSearchInput ? opnameSearchInput.value : '').trim().toLowerCase();
    const selectedKlasifikasi = (filterKlasifikasi ? filterKlasifikasi.value : '').trim().toUpperCase();
    const selectedStatus = (filterStatus ? filterStatus.value : '').trim().toLowerCase();

    filteredItems = allItems.filter((item) => {
      // 1. Text Search across Code, Name, Area/Rak
      if (searchQuery) {
        const code = String(item.item_code || '').toLowerCase();
        const name = String(item.item_name || '').toLowerCase();
        const area = String(item.area_name || '').toLowerCase();
        if (!code.includes(searchQuery) && !name.includes(searchQuery) && !area.includes(searchQuery)) {
          return false;
        }
      }

      // 2. Filter Klasifikasi
      if (selectedKlasifikasi) {
        let cls = String(item.classification || '').toUpperCase();
        if (!cls) {
          const c = String(item.item_code || '').toUpperCase();
          if (c.startsWith('RM')) cls = 'RM';
          else if (c.startsWith('WIP')) cls = 'WIP';
          else if (c.startsWith('FG')) cls = 'FG';
        }
        if (cls !== selectedKlasifikasi) return false;
      }

      // 3. Filter Status
      if (selectedStatus) {
        const hasCount = item.physical_qty !== null && item.physical_qty !== undefined;
        if (selectedStatus === 'belum_diperiksa') {
          if (hasCount) return false;
        } else if (selectedStatus === 'sesuai') {
          if (!hasCount || Number(item.discrepancy_qty) !== 0) return false;
        } else if (selectedStatus === 'selisih') {
          if (!hasCount || Number(item.discrepancy_qty) === 0) return false;
        }
      }

      return true;
    });

    currentPage = 1;
    renderTable();
  }

  /* =========================================================================
     7. TABLE & PAGINATION RENDERING
     ========================================================================= */
  function renderTable() {
    if (!tableBody) return;

    const total = filteredItems.length;
    const totalPages = Math.max(1, Math.ceil(total / rowsPerPage));
    if (currentPage > totalPages) currentPage = totalPages;

    const startIdx = (currentPage - 1) * rowsPerPage;
    const endIdx = Math.min(startIdx + rowsPerPage, total);
    const pageItems = filteredItems.slice(startIdx, endIdx);

    tableBody.innerHTML = '';

    if (total === 0) {
      if (tableEmptyState) tableEmptyState.style.display = 'flex';
      if (paginationSummary) paginationSummary.textContent = 'Menampilkan 0 dari 0 data';
      if (paginationControls) paginationControls.innerHTML = '';
      return;
    }

    if (tableEmptyState) tableEmptyState.style.display = 'none';

    // Summary text e.g. "Menampilkan 1 – 8 dari 120 data"
    if (paginationSummary) {
      paginationSummary.textContent = `Menampilkan ${startIdx + 1} – ${endIdx} dari ${total} data`;
    }

    const isEditable = canOperatorEdit();

    pageItems.forEach((item, idx) => {
      const rowNo = startIdx + idx + 1;
      const unit = getUnitLabel(item);
      const isUnexamined = item.physical_qty === null || item.physical_qty === undefined;
      const discrepancyNum = isUnexamined ? null : Number(item.discrepancy_qty);

      // Klasifikasi Badge
      const classificationBadge = getClassificationBadge(item.classification || item.item_code, item.item_name);

      // Selisih formatting
      let selisihHtml = '<span class="diff-zero">-</span>';
      let statusBadgeHtml = '<span class="badge-status status-unexamined">Belum Diperiksa</span>';

      if (!isUnexamined) {
        if (discrepancyNum < 0) {
          selisihHtml = `<span class="diff-negative">${formatQuantity(discrepancyNum)} ${unit}</span>`;
          statusBadgeHtml = '<span class="badge-status status-selisih">Selisih</span>';
        } else if (discrepancyNum > 0) {
          selisihHtml = `<span class="diff-positive">+${formatQuantity(discrepancyNum)} ${unit}</span>`;
          statusBadgeHtml = '<span class="badge-status status-selisih">Selisih</span>';
        } else {
          selisihHtml = `<span class="diff-zero">0 ${unit}</span>`;
          statusBadgeHtml = '<span class="badge-status status-sesuai">Sesuai</span>';
        }
      }

      // Stok fisik string
      const fisikStr = isUnexamined ? '-' : `${formatQuantity(item.physical_qty)} ${unit}`;
      const sistemStr = `${formatQuantity(item.system_qty)} ${unit}`;

      // Edit Button
      let editBtnHtml = '';
      if (userRole === 'operator') {
        const disabledAttr = isEditable ? '' : 'disabled title="Sesi sedang menunggu persetujuan / telah selesai"';
        editBtnHtml = `
          <button type="button" class="btn-edit-opname" data-item-id="${item.item_id}" data-area-id="${item.warehouse_area_id}" ${disabledAttr}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 20h9"></path>
              <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
            </svg>
            Edit
          </button>
        `;
      } else {
        // Admin or Pimpinan: read-only monitor
        editBtnHtml = `
          <button type="button" class="btn-edit-opname" disabled title="Akses monitor & pengawasan (Read-Only)">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
              <circle cx="12" cy="12" r="3"></circle>
            </svg>
            Lihat
          </button>
        `;
      }

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td class="cell-no" style="text-align: center;">${rowNo}</td>
        <td class="cell-code">${escapeHtml(item.item_code)}</td>
        <td class="cell-name">${escapeHtml(item.item_name)}</td>
        <td class="cell-classification" style="text-align: center;">${classificationBadge}</td>
        <td class="cell-variant" style="text-align: center;">${escapeHtml(item.variant || '-')}</td>
        <td class="cell-area">${escapeHtml(item.area_name || '-')}</td>
        <td class="cell-qty">${sistemStr}</td>
        <td class="cell-qty">${fisikStr}</td>
        <td class="cell-selisih">${selisihHtml}</td>
        <td class="cell-status" style="text-align: center;">${statusBadgeHtml}</td>
        <td class="cell-aksi" style="text-align: center;">${editBtnHtml}</td>
      `;

      // Attach click handler to edit button
      const btnEdit = tr.querySelector('.btn-edit-opname');
      if (btnEdit && isEditable) {
        btnEdit.addEventListener('click', () => openEditModal(item));
      }

      tableBody.appendChild(tr);
    });

    renderPaginationControls(totalPages);
  }

  function renderPaginationControls(totalPages) {
    if (!paginationControls) return;
    paginationControls.innerHTML = '';
    if (totalPages <= 1) return;

    // Previous Button (<)
    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'pagination-btn';
    prevBtn.innerHTML = '&lt;';
    prevBtn.disabled = currentPage === 1;
    prevBtn.addEventListener('click', () => {
      if (currentPage > 1) {
        currentPage -= 1;
        renderTable();
      }
    });
    paginationControls.appendChild(prevBtn);

    // Page Numbers with Ellipses
    const pagesToRender = getPaginationNumbers(currentPage, totalPages);
    pagesToRender.forEach((p) => {
      if (p === '...') {
        const ellipsis = document.createElement('span');
        ellipsis.className = 'pagination-ellipsis';
        ellipsis.textContent = '...';
        paginationControls.appendChild(ellipsis);
      } else {
        const pageBtn = document.createElement('button');
        pageBtn.type = 'button';
        pageBtn.className = `pagination-btn ${p === currentPage ? 'is-active' : ''}`;
        pageBtn.textContent = p;
        pageBtn.addEventListener('click', () => {
          currentPage = p;
          renderTable();
        });
        paginationControls.appendChild(pageBtn);
      }
    });

    // Next Button (>)
    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'pagination-btn';
    nextBtn.innerHTML = '&gt;';
    nextBtn.disabled = currentPage === totalPages;
    nextBtn.addEventListener('click', () => {
      if (currentPage < totalPages) {
        currentPage += 1;
        renderTable();
      }
    });
    paginationControls.appendChild(nextBtn);
  }

  function getPaginationNumbers(curr, total) {
    if (total <= 7) {
      return Array.from({ length: total }, (_, i) => i + 1);
    }
    if (curr <= 4) {
      return [1, 2, 3, 4, 5, '...', total];
    }
    if (curr >= total - 3) {
      return [1, '...', total - 4, total - 3, total - 2, total - 1, total];
    }
    return [1, '...', curr - 1, curr, curr + 1, '...', total];
  }

  /* =========================================================================
     8. TAB 2: CATATAN OPERATOR
     ========================================================================= */
  function renderCatatanOperatorTab() {
    if (!currentSession) return;

    if (catatanGeneralText) {
      catatanGeneralText.textContent = currentSession.notes || 'Tidak ada catatan umum dari operator untuk sesi ini.';
    }
    if (catatanPicName) {
      catatanPicName.textContent = currentSession.pic_operator || currentSession.submitted_by_name || 'Rizki Pratama';
    }
    if (catatanDateVal) {
      catatanDateVal.textContent = formatIndoDate(currentSession.opname_date || currentSession.created_at);
    }

    const discrepancyItems = allItems.filter(i => {
      return (i.physical_qty !== null && Number(i.discrepancy_qty) !== 0) || (i.notes && i.notes.trim());
    });

    if (catatanTotalSelisihCount) {
      catatanTotalSelisihCount.textContent = `${discrepancyItems.length} Barang`;
    }
    if (catatanItemBadge) {
      catatanItemBadge.textContent = `${discrepancyItems.length} Item Memiliki Catatan / Selisih`;
    }

    if (!operatorNotesTableBody) return;
    operatorNotesTableBody.innerHTML = '';

    if (discrepancyItems.length === 0) {
      operatorNotesTableBody.innerHTML = `
        <tr>
          <td colspan="6" style="text-align: center; color: #64748B; padding: 24px;">
            Seluruh barang sesuai tanpa catatan selisih.
          </td>
        </tr>
      `;
      return;
    }

    discrepancyItems.forEach((it, idx) => {
      const unit = getUnitLabel(it);
      const diffNum = Number(it.discrepancy_qty || 0);
      let diffBadge = `<span class="diff-zero">0 ${unit}</span>`;
      if (diffNum < 0) {
        diffBadge = `<span class="diff-negative">${formatQuantity(diffNum)} ${unit}</span>`;
      } else if (diffNum > 0) {
        diffBadge = `<span class="diff-positive">+${formatQuantity(diffNum)} ${unit}</span>`;
      }

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td style="text-align: center;">${idx + 1}</td>
        <td class="cell-code">${escapeHtml(it.item_code)}</td>
        <td class="cell-name">${escapeHtml(it.item_name)}</td>
        <td class="cell-area">${escapeHtml(it.area_name || '-')}</td>
        <td>${diffBadge}</td>
        <td>${escapeHtml(it.notes || 'Selisih fisik ditemukan saat pencatatan')}</td>
      `;
      operatorNotesTableBody.appendChild(tr);
    });
  }

  /* =========================================================================
     9. MODAL: EDIT PHYSICAL COUNT
     ========================================================================= */
  function openEditModal(item) {
    if (!item) return;
    currentEditingItem = item;

    const unit = getUnitLabel(item);
    if (modalItemId) modalItemId.value = item.item_id;
    if (modalAreaId) modalAreaId.value = item.warehouse_area_id;
    if (modalItemName) modalItemName.textContent = item.item_name;
    if (modalItemCode) modalItemCode.textContent = `(${item.item_code})`;
    if (modalItemClassVar) {
      modalItemClassVar.textContent = `${item.classification || '-'} / ${item.variant || '-'}`;
    }
    if (modalItemLocation) {
      modalItemLocation.textContent = item.display_location || `${currentSession ? currentSession.warehouse_name : 'Gudang'} / ${item.area_name}`;
    }
    if (modalSystemQty) {
      modalSystemQty.textContent = `${formatQuantity(item.system_qty)} ${unit}`;
    }
    if (modalUnitLabel) modalUnitLabel.textContent = unit;

    if (inputFisik) {
      inputFisik.value = item.physical_qty !== null && item.physical_qty !== undefined ? item.physical_qty : item.system_qty;
    }
    if (inputKeterangan) {
      inputKeterangan.value = item.notes || '';
    }

    updateModalDiffPreview();

    if (modalBackdrop) {
      modalBackdrop.classList.add('is-open');
    }
  }

  function closeEditModal() {
    if (modalBackdrop) modalBackdrop.classList.remove('is-open');
    currentEditingItem = null;
  }

  function updateModalDiffPreview() {
    if (!currentEditingItem || !inputFisik || !modalDiffPreview) return;
    const unit = getUnitLabel(currentEditingItem);
    const systemQty = Number(currentEditingItem.system_qty || 0);
    const inputVal = inputFisik.value.trim() === '' ? 0 : Number(inputFisik.value);
    const diff = inputVal - systemQty;

    let diffText = '';
    if (diff < 0) {
      diffText = `<span class="diff-negative">${formatQuantity(diff)} ${unit} (Kurang)</span>`;
    } else if (diff > 0) {
      diffText = `<span class="diff-positive">+${formatQuantity(diff)} ${unit} (Lebih)</span>`;
    } else {
      diffText = `<span class="diff-zero">0 ${unit} (Sesuai)</span>`;
    }

    modalDiffPreview.innerHTML = `Perkiraan selisih: <strong>${diffText}</strong>`;
  }

  if (inputFisik) {
    inputFisik.addEventListener('input', updateModalDiffPreview);
  }

  if (modalCloseBtn) modalCloseBtn.addEventListener('click', closeEditModal);
  if (modalCancelBtn) modalCancelBtn.addEventListener('click', closeEditModal);

  if (modalForm) {
    modalForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!currentEditingItem || !currentSession) return;

      const physicalQty = Number(inputFisik.value);
      if (inputFisik.value === '' || isNaN(physicalQty) || physicalQty < 0) {
        showToast('Stok fisik harus berupa angka positif atau nol.', 'error');
        return;
      }
      const allowDecimal = Boolean(Number(currentEditingItem.allow_decimal));
      if (!allowDecimal && !Number.isInteger(physicalQty)) {
        showToast(`Satuan ${currentEditingItem.unit_code || 'ini'} harus berupa bilangan bulat.`, 'error');
        return;
      }

      const notes = inputKeterangan.value.trim();

      if (modalSubmitBtn) {
        modalSubmitBtn.disabled = true;
        modalSubmitBtn.textContent = 'Menyimpan...';
      }

      try {
        const payload = {
          items: [
            {
              item_id: currentEditingItem.item_id,
              warehouse_area_id: currentEditingItem.warehouse_area_id,
              physical_qty: physicalQty,
              expected_version: currentEditingItem.version || 1,
              notes: notes || null
            }
          ]
        };

        const res = await apiFetch(`/opname/sessions/${currentSession.id}/items`, {
          method: 'POST',
          body: payload
        });

        if (res.ok) {
          showToast('Stok fisik berhasil disimpan.', 'success');
          closeEditModal();
          await loadSessionDetail();
        } else if (res.status === 409 && res.data && res.data.code === 'COUNT_VERSION_CONFLICT') {
          const d = res.data.details || {};
          const who = d.checked_by_name ? ` oleh ${d.checked_by_name}` : '';
          const latestVal = d.current_physical_qty !== undefined && d.current_physical_qty !== null ? ` (nilai terbaru: ${d.current_physical_qty})` : '';
          showToast(`Konflik edit bersamaan${who}${latestVal}. Input Anda dipertahankan — silakan muat ulang atau simpan ulang.`, 'error');
          if (d.actual_version) {
            currentEditingItem.version = Number(d.actual_version);
          }
          await loadSessionDetail();
        } else {
          const errMsg = (res.data && res.data.message) || 'Gagal menyimpan stok fisik.';
          showToast(errMsg, 'error');
        }
      } catch (err) {
        console.error('Submit count error:', err);
        showToast('Koneksi server gagal.', 'error');
      } finally {
        if (modalSubmitBtn) {
          modalSubmitBtn.disabled = false;
          modalSubmitBtn.textContent = 'Simpan Perubahan';
        }
      }
    });
  }

  /* =========================================================================
     10. EXCEL EXPORT HANDLER
     ========================================================================= */
  if (btnExportExcel) {
    btnExportExcel.addEventListener('click', async () => {
      if (!currentSession) {
        showToast('Sesi stock opname belum dimuat.', 'error');
        return;
      }

      btnExportExcel.disabled = true;
      const originalText = btnExportExcel.innerHTML;
      btnExportExcel.innerHTML = '<span>Mengunduh...</span>';

      try {
        const url = `${apiConfig ? apiConfig.API_BASE_URL : '/api'}/opname/sessions/${currentSession.id}/export`;
        const res = await fetch(url, {
          method: 'GET',
          credentials: 'include'
        });

        if (!res.ok) {
          throw new Error('Gagal mengunduh file Excel.');
        }

        const blob = await res.blob();
        const disposition = res.headers.get('content-disposition');
        let filename = `detail-stock-opname-${currentSession.session_code || currentSession.id}.xlsx`;
        if (disposition && disposition.includes('filename=')) {
          const match = disposition.match(/filename="?([^";]+)"?/);
          if (match && match[1]) filename = match[1];
        }

        const downloadUrl = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = downloadUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(downloadUrl);

        showToast('Laporan Excel berhasil diunduh.', 'success');
      } catch (err) {
        console.error('Excel export error:', err);
        showToast('Gagal mengunduh file Excel.', 'error');
      } finally {
        btnExportExcel.disabled = false;
        btnExportExcel.innerHTML = originalText;
      }
    });
  }

  /* =========================================================================
     11. TABS SWITCHING
     ========================================================================= */
  if (tabRincianBarang && tabCatatanOperator) {
    tabRincianBarang.addEventListener('click', () => {
      activeTab = 'rincian';
      tabRincianBarang.classList.add('active');
      tabCatatanOperator.classList.remove('active');
      if (tabContentRincian) tabContentRincian.style.display = 'block';
      if (tabContentCatatan) tabContentCatatan.style.display = 'none';
    });

    tabCatatanOperator.addEventListener('click', () => {
      activeTab = 'catatan';
      tabCatatanOperator.classList.add('active');
      tabRincianBarang.classList.remove('active');
      if (tabContentRincian) tabContentRincian.style.display = 'none';
      if (tabContentCatatan) tabContentCatatan.style.display = 'block';
      renderCatatanOperatorTab();
    });
  }

  /* =========================================================================
     12. SEARCH & FILTER EVENTS
     ========================================================================= */
  if (opnameSearchInput) {
    opnameSearchInput.addEventListener('input', () => {
      applyFilters();
    });
  }

  if (filterKlasifikasi) {
    filterKlasifikasi.addEventListener('change', () => {
      applyFilters();
    });
  }

  if (filterStatus) {
    filterStatus.addEventListener('change', () => {
      applyFilters();
    });
  }

  if (btnResetFilter) {
    btnResetFilter.addEventListener('click', () => {
      if (opnameSearchInput) opnameSearchInput.value = '';
      if (filterKlasifikasi) filterKlasifikasi.value = '';
      if (filterStatus) filterStatus.value = '';
      applyFilters();
    });
  }

  // Back button handler
  if (btnBackToList) {
    btnBackToList.addEventListener('click', () => {
      window.location.href = 'stock-opname.html';
    });
  }

  /* =========================================================================
     13. SUBMIT APPROVAL HANDLER
     ========================================================================= */
  if (btnSubmitApproval) {
    btnSubmitApproval.addEventListener('click', async () => {
      if (!currentSession || !canOperatorEdit()) return;

      const unexaminedCount = allItems.filter(i => i.physical_qty === null || i.physical_qty === undefined).length;
      let confirmMsg = 'Apakah Anda yakin ingin mengajukan hasil Stock Opname ini kepada Pimpinan untuk disetujui?';
      if (unexaminedCount > 0) {
        confirmMsg = `Perhatian: Masih terdapat ${unexaminedCount} barang yang belum diperiksa.\n\nApakah Anda tetap ingin mengajukan hasil Stock Opname ini kepada Pimpinan?`;
      }

      if (!window.confirm(confirmMsg)) {
        return;
      }

      try {
        btnSubmitApproval.disabled = true;
        btnSubmitApproval.innerHTML = '<span>Mengajukan...</span>';

        const res = await apiFetch(`/opname/sessions/${currentSession.id}/submit`, {
          method: 'POST',
          body: {}
        });

        if (res.ok) {
          showToast('Kegiatan stock opname berhasil diajukan untuk persetujuan Pimpinan.', 'success');
          await loadSessionDetail();
        } else {
          const msg = (res.data && res.data.message) || 'Gagal mengajukan persetujuan.';
          showToast(msg, 'error');
        }
      } catch (err) {
        console.error('Submit error:', err);
        showToast('Terjadi kesalahan koneksi server.', 'error');
      } finally {
        if (btnSubmitApproval) {
          btnSubmitApproval.disabled = false;
          btnSubmitApproval.innerHTML = `
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M22 2L11 13"></path>
              <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
            </svg>
            <span>Ajukan Persetujuan</span>
          `;
        }
      }
    });
  }

  /* =========================================================================
     14. BARCODE SCANNER INTEGRATION
     ========================================================================= */
  function openBarcodeScanner() {
    if (!barcodeLookupBackdrop || !barcodeLookupScannerHost || !window.OStockBarcodeScanner) return;
    barcodeLookupBackdrop.classList.add('is-open');

    if (!barcodeScannerInstance) {
      barcodeScannerInstance = new window.OStockBarcodeScanner({
        container: barcodeLookupScannerHost,
        title: 'Scan Barcode Barang',
        cameraNotice: 'Arahkan kamera ke barcode atau kode barang untuk verifikasi stok opname.',
        manualLabel: 'Ketik Kode Barang / Barcode',
        manualPlaceholder: 'Contoh: RM-001 atau 8991234567890',
        manualHint: 'Scan barcode dengan scanner USB/Bluetooth (Enter) atau ketik lalu klik Cari.',
        onDetected: async (barcode) => {
          await handleScannedBarcode(barcode);
        },
        onCancel: () => {
          closeBarcodeScanner();
        }
      });
    }

    barcodeScannerInstance.open({ tab: 'camera' });
  }

  async function closeBarcodeScanner() {
    if (barcodeLookupBackdrop) {
      barcodeLookupBackdrop.classList.remove('is-open');
    }
    if (barcodeScannerInstance) {
      await barcodeScannerInstance.stop();
    }
  }

  async function handleScannedBarcode(code) {
    if (!code) return;
    const clean = String(code).trim().toLowerCase();

    // Match all rows by item_code or barcode (case-insensitive) across areas
    const matches = allItems.filter(it => {
      const itCode = String(it.item_code || '').trim().toLowerCase();
      const itBarcode = String(it.barcode || '').trim().toLowerCase();
      return itCode === clean || itBarcode === clean;
    });

    if (matches.length === 0) {
      showToast(`Barang tidak terdaftar pada cakupan kegiatan ini. ("${code}")`, 'error');
      return;
    }

    await closeBarcodeScanner();

    // Switch to Rincian tab
    if (activeTab !== 'rincian' && tabRincianBarang) {
      tabRincianBarang.click();
    }

    if (matches.length === 1) {
      const matchedItem = matches[0];
      showToast(`Barang ditemukan: ${matchedItem.item_code} - ${matchedItem.item_name}`, 'success');

      if (opnameSearchInput) opnameSearchInput.value = '';
      if (filterKlasifikasi) filterKlasifikasi.value = '';
      if (filterStatus) filterStatus.value = '';
      applyFilters();

      const foundIdx = filteredItems.findIndex(i => i.item_id === matchedItem.item_id && i.warehouse_area_id === matchedItem.warehouse_area_id);
      if (foundIdx !== -1) {
        currentPage = Math.floor(foundIdx / rowsPerPage) + 1;
        renderTable();

        const rows = tableBody.querySelectorAll('tr');
        const targetRow = Array.from(rows).find(r => {
          return Boolean(r.querySelector(`.btn-edit-opname[data-item-id="${matchedItem.item_id}"][data-area-id="${matchedItem.warehouse_area_id}"]`));
        });
        if (targetRow) {
          targetRow.classList.add('barcode-highlight-row');
          targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }

      if (canOperatorEdit()) {
        setTimeout(() => {
          openEditModal(matchedItem);
        }, 300);
      }
    } else {
      // Multiple locations for the same item: filter to this item so operator chooses the area/rak
      if (opnameSearchInput) opnameSearchInput.value = matches[0].item_code || code;
      if (filterKlasifikasi) filterKlasifikasi.value = '';
      if (filterStatus) filterStatus.value = '';
      applyFilters();
      showToast(`Barang ${matches[0].item_code} ditemukan di ${matches.length} area/rak. Silakan pilih lokasi lalu klik Edit.`, 'info');
    }
  }

  if (btnScanBarcode) {
    btnScanBarcode.addEventListener('click', openBarcodeScanner);
  }

  if (barcodeLookupCloseBtn) {
    barcodeLookupCloseBtn.addEventListener('click', closeBarcodeScanner);
  }

  if (barcodeLookupBackdrop) {
    barcodeLookupBackdrop.addEventListener('click', (e) => {
      if (e.target === barcodeLookupBackdrop) {
        closeBarcodeScanner();
      }
    });
  }

  /* =========================================================================
     15. KEYBOARD ACCESSIBILITY (Modals & Escape)
     ========================================================================= */
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeEditModal();
      closeBarcodeScanner();
      if (window.innerWidth <= 768 && window.OSTOCK_SIDEBAR) {
        window.OSTOCK_SIDEBAR.close();
      }
    }
  });

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* =========================================================================
     14. INITIALIZATION
     ========================================================================= */
  async function init() {
    await resolveCurrentUser();
    await loadSessionDetail();

    if (window.OSTOCK_REALTIME) {
      window.OSTOCK_REALTIME.subscribe(
        [
          'opname:item-updated',
          'opname:progress-updated',
          'opname:submitted',
          'opname:approved',
          'opname:rejected',
          'opname:returned',
          'opname:updated',
          'opname:conflict'
        ],
        (payload) => {
          if (currentSession && (!payload || !payload.sessionId || Number(payload.sessionId) === Number(currentSession.id))) {
            loadSessionDetail();
          }
        },
        { debounceMs: 250 }
      );
      window.OSTOCK_REALTIME.onReconnect(() => loadSessionDetail());
    }
  }

  init();
});
