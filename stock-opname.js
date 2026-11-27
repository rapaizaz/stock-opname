/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - STOCK OPNAME MAIN PAGE CONTROLLER
 * Phase 02.1 - Sesi Stock Opname Management & Dashboard Overview
 * =============================================================================
 */

(function () {
  'use strict';

  // State Management
  const state = {
    currentUser: null,
    sessions: [],
    summary: {
      total: 0,
      in_progress: 0,
      pending_approval: 0,
      approved: 0
    },
    warehouses: [],
    pagination: {
      page: 1,
      limit: 5,
      totalItems: 0,
      totalPages: 1
    },
    filters: {
      search: '',
      warehouse_id: '',
      status: '',
      period: ''
    },
    searchDebounceTimer: null
  };

  // DOM Elements
  const elements = {
    // Stat counters
    statTotalKegiatan: document.getElementById('statTotalKegiatan'),
    statBerjalan: document.getElementById('statBerjalan'),
    statMenunggu: document.getElementById('statMenunggu'),
    statSelesai: document.getElementById('statSelesai'),

    // Action button
    btnOpenCreateModal: document.getElementById('btnOpenCreateModal'),

    // Filters
    searchActivityInput: document.getElementById('searchActivityInput'),
    filterWarehouse: document.getElementById('filterWarehouse'),
    filterStatus: document.getElementById('filterStatus'),
    filterPeriod: document.getElementById('filterPeriod'),
    btnRefresh: document.getElementById('btnRefresh'),

    // Table & Pagination
    tableBody: document.getElementById('opnameListTableBody'),
    emptyState: document.getElementById('listEmptyState'),
    btnResetList: document.getElementById('btnResetList'),
    paginationBar: document.getElementById('opnamePaginationBar'),
    paginationSummary: document.getElementById('paginationSummary'),
    paginationControls: document.getElementById('paginationControls'),

    // Layout & Push Sidebar
    appLayout: document.getElementById('appLayout'),
    hamburgerBtn: document.getElementById('hamburgerBtn'),
    sidebarDrawer: document.getElementById('sidebarDrawer'),
    sidebarCloseBtn: document.getElementById('sidebarCloseBtn'),
    sidebarOverlay: document.getElementById('sidebarOverlay'),

    // Navigation elements
    navPersetujuanItem: document.getElementById('navPersetujuanItem'),
    navManageUserItem: document.getElementById('navManageUserItem'),
    navUserName: document.getElementById('navUserName'),
    navUserRole: document.getElementById('navUserRole'),

    // Modal Create
    modalCreateOpname: document.getElementById('modalCreateOpname'),
    modalCreateCloseBtn: document.getElementById('modalCreateCloseBtn'),
    modalCreateCancelBtn: document.getElementById('modalCreateCancelBtn'),
    createOpnameForm: document.getElementById('createOpnameForm'),
    createTitle: document.getElementById('createTitle'),
    createWarehouse: document.getElementById('createWarehouse'),
    createAreaSelect: document.getElementById('createAreaSelect'),
    createAreaCheckboxes: document.getElementById('createAreaCheckboxes'),
    createPicOperator: document.getElementById('createPicOperator'),
    createTeamCheckboxes: document.getElementById('createTeamCheckboxes'),
    createPeriod: document.getElementById('createPeriod'),
    createDate: document.getElementById('createDate'),
    createNotes: document.getElementById('createNotes'),
    btnSubmitCreateOpname: document.getElementById('btnSubmitCreateOpname'),

    // Toast
    toastContainer: document.getElementById('toastContainer')
  };

  // Helper: Toast Notifications
  function showToast(message, type = 'info') {
    if (!elements.toastContainer) return;
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    elements.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.3s ease';
      setTimeout(() => toast.remove(), 300);
    }, 3500);
  }

  // Escape HTML to prevent XSS
  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Format Date DD/MM/YYYY
  function formatDateIndo(dateStr) {
    if (!dateStr) return '-';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return String(dateStr);
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      return `${day}/${month}/${year}`;
    } catch {
      return String(dateStr);
    }
  }

  // Resolve Current User and Enforce RBAC
  async function resolveCurrentUser() {
    try {
      const res = await window.OSTOCK_API_CONFIG.apiFetch('/auth/me');
      const payload = res && res.data ? res.data : res;
      if (payload && payload.user) {
        state.currentUser = payload.user;

        // Check if user must change password
        if (state.currentUser.must_change_password) {
          window.location.href = 'change-password.html';
          return null;
        }

        applyUserPermissions(state.currentUser);
        return state.currentUser;
      }
    } catch (err) {
      console.warn('Auth check failed:', err);
    }

    // Fallback: check profile endpoint
    try {
      const resProfile = await window.OSTOCK_API_CONFIG.apiFetch('/profile');
      const payloadProfile = resProfile && resProfile.data ? resProfile.data : resProfile;
      const user = payloadProfile && (payloadProfile.user || (payloadProfile.data && payloadProfile.data.user));
      if (user) {
        state.currentUser = user;
        if (state.currentUser.must_change_password) {
          window.location.href = 'change-password.html';
          return null;
        }
        applyUserPermissions(state.currentUser);
        return state.currentUser;
      }
    } catch {
      // Unauthenticated, redirect to login
      window.location.href = 'index.html';
      return null;
    }

    window.location.href = 'index.html';
    return null;
  }

  // Apply Role-based UI visibility
  function applyUserPermissions(user) {
    if (!user) return;
    const role = (user.role || '').toLowerCase();

    // Set navbar user info
    if (elements.navUserName) elements.navUserName.textContent = user.name || 'User ACM';
    if (elements.navUserRole) {
      elements.navUserRole.textContent = role.charAt(0).toUpperCase() + role.slice(1);
    }

    // Role: Operator -> Show "+ Buat Kegiatan" button
    if (elements.btnOpenCreateModal) {
      if (role === 'operator') {
        elements.btnOpenCreateModal.style.display = 'inline-flex';
      } else {
        elements.btnOpenCreateModal.style.display = 'none';
      }
    }

    // Role: Pimpinan -> Show "Persetujuan" menu
    if (elements.navPersetujuanItem) {
      elements.navPersetujuanItem.style.display = (role === 'pimpinan') ? 'block' : 'none';
    }

    // Role: Admin -> Show "Manage User" menu
    if (elements.navManageUserItem) {
      elements.navManageUserItem.style.display = (role === 'admin') ? 'block' : 'none';
    }
  }

  // Active operators & warehouse areas state
  let activeOperators = [];
  let currentWarehouseAreas = [];

  // Fetch Warehouses for dropdown
  async function loadWarehouses() {
    try {
      const res = await window.OSTOCK_API_CONFIG.apiFetch('/warehouses');
      const payload = res && res.data ? res.data : res;
      const list = Array.isArray(payload)
        ? payload
        : (payload && Array.isArray(payload.warehouses)
          ? payload.warehouses
          : (payload && Array.isArray(payload.data) ? payload.data : []));
      state.warehouses = list;

      // Populate filter dropdown
      if (elements.filterWarehouse) {
        elements.filterWarehouse.innerHTML = '<option value="">Semua Gudang</option>';
        list.forEach(w => {
          const opt = document.createElement('option');
          opt.value = w.id;
          opt.textContent = w.name;
          elements.filterWarehouse.appendChild(opt);
        });
      }

      // Populate create modal dropdown
      if (elements.createWarehouse) {
        elements.createWarehouse.innerHTML = '<option value="">Pilih Gudang Target...</option>';
        list.forEach(w => {
          const opt = document.createElement('option');
          opt.value = w.id;
          opt.textContent = `${w.code ? w.code + ' - ' : ''}${w.name}`;
          elements.createWarehouse.appendChild(opt);
        });
      }
    } catch (err) {
      console.warn('Gagal memuat daftar gudang:', err);
    }
  }

  let operatorLoadSeq = 0;

  function syncCreateSubmitButtonState() {
    if (!elements.btnSubmitCreateOpname) return;
    const hasValidPic = Boolean(
      activeOperators.length > 0 &&
      elements.createPicOperator &&
      elements.createPicOperator.value
    );
    elements.btnSubmitCreateOpname.disabled = !hasValidPic;
  }

  function setOperatorControlsState(mode, errorMessage = '') {
    if (elements.createPicOperator) {
      if (mode === 'no_warehouse') {
        elements.createPicOperator.innerHTML = '<option value="">Pilih gudang terlebih dahulu...</option>';
      } else if (mode === 'loading') {
        elements.createPicOperator.innerHTML = '<option value="">Memuat daftar operator...</option>';
      } else if (mode === 'error') {
        elements.createPicOperator.innerHTML = '<option value="">Gagal memuat daftar operator</option>';
      } else if (mode === 'empty') {
        elements.createPicOperator.innerHTML = '<option value="">Tidak ada operator yang memenuhi syarat</option>';
      }
    }

    if (elements.createTeamCheckboxes) {
      if (mode === 'no_warehouse') {
        elements.createTeamCheckboxes.innerHTML = '<span class="text-muted" style="font-size: 12px;">Pilih gudang terlebih dahulu untuk memuat daftar operator...</span>';
      } else if (mode === 'loading') {
        elements.createTeamCheckboxes.innerHTML = '<span class="text-muted" style="font-size: 12px;">Memuat daftar operator...</span>';
      } else if (mode === 'error') {
        const msg = errorMessage ? ` (${escapeHtml(errorMessage)})` : '';
        elements.createTeamCheckboxes.innerHTML = `<span style="color: #dc2626; font-size: 12px;">Gagal mengambil data operator${msg}.</span>`;
      } else if (mode === 'empty') {
        elements.createTeamCheckboxes.innerHTML = '<span style="color: #64748b; font-size: 12px;">Tidak ada operator yang memenuhi syarat untuk gudang/area ini.</span>';
      }
    }

    syncCreateSubmitButtonState();
  }

  function renderTeamCheckboxes(preservedIds = null) {
    if (!elements.createTeamCheckboxes) return;

    const selectedSet = preservedIds instanceof Set
      ? preservedIds
      : new Set(
          Array.from(elements.createTeamCheckboxes.querySelectorAll('input[type="checkbox"]:checked'))
            .map((cb) => String(cb.value))
        );

    const selectedPicId = elements.createPicOperator ? String(elements.createPicOperator.value || '') : '';
    const seenIds = new Set();
    const candidates = activeOperators.filter((op) => {
      const idStr = String(op.id);
      if (idStr === selectedPicId || seenIds.has(idStr)) return false;
      seenIds.add(idStr);
      return true;
    });

    elements.createTeamCheckboxes.innerHTML = '';

    if (activeOperators.length === 0) {
      setOperatorControlsState('empty');
      return;
    }

    if (candidates.length === 0) {
      elements.createTeamCheckboxes.innerHTML = '<span style="color: #64748b; font-size: 12px;">Tidak ada operator lain yang memenuhi syarat.</span>';
      return;
    }

    candidates.forEach((op) => {
      const idStr = String(op.id);
      const label = document.createElement('label');
      label.className = 'team-member-checkbox-label';
      label.style.display = 'inline-flex';
      label.style.alignItems = 'center';
      label.style.gap = '6px';
      label.style.fontSize = '13px';
      label.style.cursor = 'pointer';
      label.style.padding = '4px 8px';
      label.style.borderRadius = '6px';
      label.style.border = '1px solid #e2e8f0';
      label.style.background = '#f8fafc';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.name = 'team_members';
      cb.value = idStr;
      cb.checked = selectedSet.has(idStr);

      const textSpan = document.createElement('span');
      textSpan.textContent = op.area_gudang ? `${op.name} (${op.area_gudang})` : op.name;

      label.appendChild(cb);
      label.appendChild(textSpan);
      elements.createTeamCheckboxes.appendChild(label);
    });
  }

  // Fetch Eligible Active Operators for PIC and Team selection based on selected warehouse/area
  async function loadEligibleOperators() {
    const warehouseId = elements.createWarehouse ? String(elements.createWarehouse.value || '').trim() : '';
    if (!warehouseId) {
      activeOperators = [];
      setOperatorControlsState('no_warehouse');
      return;
    }

    const seq = ++operatorLoadSeq;
    const prevPicId = elements.createPicOperator ? String(elements.createPicOperator.value || '') : '';
    const prevTeamIds = elements.createTeamCheckboxes
      ? new Set(
          Array.from(elements.createTeamCheckboxes.querySelectorAll('input[type="checkbox"]:checked'))
            .map((cb) => String(cb.value))
        )
      : new Set();

    setOperatorControlsState('loading');

    try {
      const params = new URLSearchParams({ warehouse_id: warehouseId });
      if (elements.createAreaSelect && elements.createAreaSelect.value === 'custom' && elements.createAreaCheckboxes) {
        const checkedAreaIds = Array.from(
          elements.createAreaCheckboxes.querySelectorAll('input[type="checkbox"]:checked')
        ).map((cb) => cb.value);
        if (checkedAreaIds.length > 0) {
          params.set('area_ids', checkedAreaIds.join(','));
        }
      }

      const res = await window.OSTOCK_API_CONFIG.apiFetch(`/stock-opname/eligible-operators?${params.toString()}`);
      if (seq !== operatorLoadSeq) return;

      if (!res || !res.ok) {
        activeOperators = [];
        const errMsg = (res && res.data && res.data.message) ? res.data.message : `HTTP ${res ? res.status : 'Error'}`;
        setOperatorControlsState('error', errMsg);
        return;
      }

      const payload = res.data || {};
      const list = Array.isArray(payload.operators)
        ? payload.operators
        : (Array.isArray(payload.data) ? payload.data : (Array.isArray(payload) ? payload : []));

      activeOperators = list;

      if (activeOperators.length === 0) {
        setOperatorControlsState('empty');
        return;
      }

      if (elements.createPicOperator) {
        elements.createPicOperator.innerHTML = '<option value="">-- Pilih PIC Operator --</option>';
        activeOperators.forEach((op) => {
          const opt = document.createElement('option');
          opt.value = String(op.id);
          opt.textContent = op.area_gudang ? `${op.name} (${op.area_gudang})` : op.name;
          elements.createPicOperator.appendChild(opt);
        });

        const currentUserId = state.currentUser ? String(state.currentUser.id) : '';
        const isCurrentUserOperator = state.currentUser && String(state.currentUser.role || '').toLowerCase() === 'operator';
        const isCurrentUserEligible = isCurrentUserOperator && activeOperators.some((op) => String(op.id) === currentUserId);
        const isPrevPicEligible = prevPicId && activeOperators.some((op) => String(op.id) === prevPicId);

        if (isPrevPicEligible) {
          elements.createPicOperator.value = prevPicId;
        } else if (isCurrentUserEligible) {
          elements.createPicOperator.value = currentUserId;
        } else {
          elements.createPicOperator.value = '';
        }
      }

      renderTeamCheckboxes(prevTeamIds);
      syncCreateSubmitButtonState();
    } catch (err) {
      if (seq !== operatorLoadSeq) return;
      console.warn('Gagal memuat operator:', err);
      activeOperators = [];
      setOperatorControlsState('error', err && err.message ? err.message : 'Koneksi gagal');
    }
  }

  // Fetch Areas for a specific warehouse
  async function loadWarehouseAreas(warehouseId) {
    if (!warehouseId) {
      currentWarehouseAreas = [];
      renderAreaCheckboxes([]);
      return;
    }
    try {
      const res = await window.OSTOCK_API_CONFIG.apiFetch(`/warehouses/${warehouseId}/areas`);
      const payload = res && res.data ? res.data : res;
      currentWarehouseAreas = Array.isArray(payload) ? payload : (payload && payload.areas ? payload.areas : (payload && payload.data ? payload.data : []));
      renderAreaCheckboxes(currentWarehouseAreas);
    } catch (err) {
      console.warn('Gagal memuat area gudang:', err);
      currentWarehouseAreas = [];
      renderAreaCheckboxes([]);
    }
  }

  // Render Area Checkboxes
  function renderAreaCheckboxes(areas) {
    if (!elements.createAreaCheckboxes) return;
    elements.createAreaCheckboxes.innerHTML = '';
    if (!areas || areas.length === 0) {
      elements.createAreaCheckboxes.innerHTML = '<span style="color: #64748b; font-size: 13px;">Belum ada data rak/area pada gudang ini.</span>';
      return;
    }
    areas.forEach(a => {
      const label = document.createElement('label');
      label.className = 'area-checkbox-label';
      label.style.display = 'inline-flex';
      label.style.alignItems = 'center';
      label.style.gap = '6px';
      label.style.fontSize = '13px';
      label.style.cursor = 'pointer';
      label.style.padding = '4px 8px';
      label.style.borderRadius = '6px';
      label.style.border = '1px solid #e2e8f0';
      label.style.background = '#f8fafc';
      label.innerHTML = `<input type="checkbox" name="opname_areas" value="${a.id}"> <span>${escapeHtml(a.name || a.code)}</span>`;
      elements.createAreaCheckboxes.appendChild(label);
    });
  }

  // Fetch Sessions from API
  async function fetchSessions() {
    try {
      const params = new URLSearchParams({
        page: state.pagination.page,
        limit: state.pagination.limit
      });

      if (state.filters.search) {
        params.append('search', state.filters.search);
      }
      if (state.filters.warehouse_id) {
        params.append('warehouse_id', state.filters.warehouse_id);
      }
      if (state.filters.status) {
        params.append('status', state.filters.status);
      }

      const res = await window.OSTOCK_API_CONFIG.apiFetch(`/opname/sessions?${params.toString()}`);
      const payload = res && res.data ? res.data : res;

      if (payload && payload.sessions) {
        state.sessions = payload.sessions;

        if (payload.summary) {
          state.summary = payload.summary;
          renderSummaryCards();
        }

        if (payload.pagination) {
          state.pagination.page = payload.pagination.page;
          state.pagination.limit = payload.pagination.limit;
          state.pagination.totalItems = payload.pagination.totalItems;
          state.pagination.totalPages = payload.pagination.totalPages;
        }

        // Populate period dropdown options dynamically if empty
        populatePeriodFilterOptions(state.sessions);

        renderTable();
        renderPagination();
      }
    } catch (err) {
      console.error('Error fetching opname sessions:', err);
      showToast('Gagal memuat data stock opname: ' + (err.message || 'Error server'), 'error');
    }
  }

  // Populate Period Dropdown
  function populatePeriodFilterOptions(sessions) {
    if (!elements.filterPeriod) return;
    if (elements.filterPeriod.options.length > 1) return; // Already populated

    const periods = new Set();
    // Default known periods
    periods.add('November 2026');
    periods.add('Oktober 2026');
    periods.add('September 2026');

    sessions.forEach(s => {
      if (s.period_label) periods.add(s.period_label);
    });

    elements.filterPeriod.innerHTML = '<option value="">Semua Periode</option>';
    periods.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p;
      opt.textContent = p;
      elements.filterPeriod.appendChild(opt);
    });
  }

  // Render Summary Cards
  function renderSummaryCards() {
    if (elements.statTotalKegiatan) {
      elements.statTotalKegiatan.textContent = state.summary.total ?? 0;
    }
    if (elements.statBerjalan) {
      elements.statBerjalan.textContent = state.summary.in_progress ?? 0;
    }
    if (elements.statMenunggu) {
      elements.statMenunggu.textContent = state.summary.pending_approval ?? 0;
    }
    if (elements.statSelesai) {
      elements.statSelesai.textContent = state.summary.approved ?? 0;
    }
  }

  // Render Table Rows
  function renderTable() {
    if (!elements.tableBody) return;

    // Filter by period client-side if selected
    let displaySessions = state.sessions;
    if (state.filters.period) {
      displaySessions = displaySessions.filter(s =>
        (s.period_label && s.period_label.toLowerCase().includes(state.filters.period.toLowerCase())) ||
        (s.title && s.title.toLowerCase().includes(state.filters.period.toLowerCase()))
      );
    }

    if (!displaySessions || displaySessions.length === 0) {
      elements.tableBody.innerHTML = '';
      if (elements.emptyState) elements.emptyState.style.display = 'flex';
      if (elements.paginationBar) elements.paginationBar.style.display = 'none';
      return;
    }

    if (elements.emptyState) elements.emptyState.style.display = 'none';
    if (elements.paginationBar) elements.paginationBar.style.display = 'flex';

    const startIndex = (state.pagination.page - 1) * state.pagination.limit;

    elements.tableBody.innerHTML = displaySessions.map((session, index) => {
      const rowNum = startIndex + index + 1;
      const statusInfo = formatStatusBadge(session.status);
      const isRunning = (session.status === 'in_progress' || session.status === 'berjalan' || session.status === 'draft');
      const actionBtnLabel = isRunning ? 'Lanjutkan' : 'Detail';
      const actionBtnIcon = isRunning
        ? `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>`
        : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;

      const areaText = session.covered_areas_label || session.area_name || '-';
      const operatorName = session.pic_operator || session.pic_operator_name || session.submitted_by_name || '-';

      return `
        <tr data-session-id="${session.id}">
          <td class="td-number">${rowNum}</td>
          <td class="td-session-title">${escapeHtml(session.title)}</td>
          <td class="td-warehouse">${escapeHtml(session.warehouse_name || 'Gudang Utama')}</td>
          <td class="td-areas">${escapeHtml(areaText)}</td>
          <td>
            <div class="td-date">
              <svg class="cell-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                <line x1="16" y1="2" x2="16" y2="6"></line>
                <line x1="8" y1="2" x2="8" y2="6"></line>
                <line x1="3" y1="10" x2="21" y2="10"></line>
              </svg>
              <span>${formatDateIndo(session.opname_date || session.created_at)}</span>
            </div>
          </td>
          <td>
            <div class="td-pic">
              <svg class="cell-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                <circle cx="12" cy="7" r="4"></circle>
              </svg>
              <span>${escapeHtml(operatorName)}</span>
            </div>
          </td>
          <td style="text-align: center;">
            <span class="badge-status-opname ${statusInfo.className}">
              ${statusInfo.icon}
              <span>${statusInfo.label}</span>
            </span>
          </td>
          <td style="text-align: right;">
            <div class="table-actions-cell">
              <a href="detail-opname.html?id=${session.id}" class="btn-action-primary" title="${actionBtnLabel} Stock Opname">
                ${actionBtnIcon}
                <span>${actionBtnLabel}</span>
              </a>
              <button type="button" class="btn-more-options" title="Opsi lainnya" aria-label="Opsi lainnya">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                  <circle cx="12" cy="5" r="2"></circle>
                  <circle cx="12" cy="12" r="2"></circle>
                  <circle cx="12" cy="19" r="2"></circle>
                </svg>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  // Format Badge Status
  function formatStatusBadge(status) {
    const s = String(status || '').toLowerCase();
    if (s === 'in_progress' || s === 'berjalan' || s === 'draft') {
      return {
        className: 'badge-berjalan',
        label: 'Berjalan',
        icon: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>`
      };
    }
    if (s === 'pending_approval' || s === 'menunggu' || s === 'submitted') {
      return {
        className: 'badge-menunggu',
        label: 'Menunggu',
        icon: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>`
      };
    }
    if (s === 'approved' || s === 'selesai') {
      return {
        className: 'badge-selesai',
        label: 'Selesai',
        icon: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`
      };
    }
    if (s === 'rejected' || s === 'ditolak') {
      return {
        className: 'badge-ditolak',
        label: 'Ditolak',
        icon: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`
      };
    }
    return {
      className: 'badge-berjalan',
      label: status,
      icon: ''
    };
  }

  // Render Pagination Controls
  function renderPagination() {
    if (!elements.paginationBar) return;

    const { page, limit, totalItems, totalPages } = state.pagination;
    const start = totalItems === 0 ? 0 : (page - 1) * limit + 1;
    const end = Math.min(page * limit, totalItems);

    if (elements.paginationSummary) {
      elements.paginationSummary.textContent = `Menampilkan ${start} – ${end} dari ${totalItems} kegiatan`;
    }

    if (!elements.paginationControls) return;

    let html = '';

    // Previous Button (<)
    html += `
      <button type="button" class="pagination-btn" id="btnPagePrev" ${page <= 1 ? 'disabled' : ''} aria-label="Halaman Sebelumnya">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="15 18 9 12 15 6"></polyline>
        </svg>
      </button>
    `;

    // Page numbers
    for (let p = 1; p <= totalPages; p++) {
      html += `
        <button type="button" class="pagination-btn ${p === page ? 'active' : ''}" data-page="${p}">
          ${p}
        </button>
      `;
    }

    // Next Button (>)
    html += `
      <button type="button" class="pagination-btn" id="btnPageNext" ${page >= totalPages ? 'disabled' : ''} aria-label="Halaman Berikutnya">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="9 18 15 12 9 6"></polyline>
        </svg>
      </button>
    `;

    elements.paginationControls.innerHTML = html;

    // Attach listeners
    const btnPrev = document.getElementById('btnPagePrev');
    if (btnPrev) {
      btnPrev.addEventListener('click', () => {
        if (state.pagination.page > 1) {
          state.pagination.page--;
          fetchSessions();
        }
      });
    }

    const btnNext = document.getElementById('btnPageNext');
    if (btnNext) {
      btnNext.addEventListener('click', () => {
        if (state.pagination.page < state.pagination.totalPages) {
          state.pagination.page++;
          fetchSessions();
        }
      });
    }

    const pageButtons = elements.paginationControls.querySelectorAll('.pagination-btn[data-page]');
    pageButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const p = parseInt(btn.getAttribute('data-page'), 10);
        if (p && p !== state.pagination.page) {
          state.pagination.page = p;
          fetchSessions();
        }
      });
    });
  }

  // Push Sidebar Layout Open/Close/Toggle (Delegated to Unified window.OSTOCK_SIDEBAR)
  function setSidebarOpen(isOpen) {
    if (window.OSTOCK_SIDEBAR) {
      window.OSTOCK_SIDEBAR.applyState(isOpen, true);
    }
  }

  function toggleSidebar() {
    if (window.OSTOCK_SIDEBAR) {
      window.OSTOCK_SIDEBAR.toggle();
    }
  }

  // Setup Event Listeners
  function setupEventListeners() {

    window.addEventListener('resize', () => {
      if (window.innerWidth > 768 && elements.sidebarOverlay) {
        elements.sidebarOverlay.classList.remove('is-open');
        elements.sidebarOverlay.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (elements.modalCreateOpname && elements.modalCreateOpname.classList.contains('is-active')) {
          closeCreateModal();
        } else if (elements.appLayout && elements.appLayout.classList.contains('sidebar-open') && window.innerWidth <= 768) {
          setSidebarOpen(false);
        }
      }
    });

    // Search input debounced
    if (elements.searchActivityInput) {
      elements.searchActivityInput.addEventListener('input', (e) => {
        clearTimeout(state.searchDebounceTimer);
        state.searchDebounceTimer = setTimeout(() => {
          state.filters.search = e.target.value.trim();
          state.pagination.page = 1;
          fetchSessions();
        }, 300);
      });
    }

    // Warehouse filter
    if (elements.filterWarehouse) {
      elements.filterWarehouse.addEventListener('change', (e) => {
        state.filters.warehouse_id = e.target.value;
        state.pagination.page = 1;
        fetchSessions();
      });
    }

    // Status filter
    if (elements.filterStatus) {
      elements.filterStatus.addEventListener('change', (e) => {
        state.filters.status = e.target.value;
        state.pagination.page = 1;
        fetchSessions();
      });
    }

    // Period filter
    if (elements.filterPeriod) {
      elements.filterPeriod.addEventListener('change', (e) => {
        state.filters.period = e.target.value;
        renderTable();
      });
    }

    // Refresh & Reset buttons
    if (elements.btnRefresh) {
      elements.btnRefresh.addEventListener('click', () => {
        resetFilters();
      });
    }

    if (elements.btnResetList) {
      elements.btnResetList.addEventListener('click', () => {
        resetFilters();
      });
    }

    // Warehouse change in create modal
    if (elements.createWarehouse) {
      elements.createWarehouse.addEventListener('change', async (e) => {
        await loadWarehouseAreas(e.target.value);
        await loadEligibleOperators();
      });
    }

    // Area selection change in create modal
    if (elements.createAreaSelect) {
      elements.createAreaSelect.addEventListener('change', (e) => {
        if (elements.createAreaCheckboxes) {
          if (e.target.value === 'custom') {
            elements.createAreaCheckboxes.style.display = 'flex';
          } else {
            elements.createAreaCheckboxes.style.display = 'none';
          }
        }
        loadEligibleOperators();
      });
    }

    // Custom area checkbox change in create modal
    if (elements.createAreaCheckboxes) {
      elements.createAreaCheckboxes.addEventListener('change', (e) => {
        if (e.target && e.target.type === 'checkbox') {
          loadEligibleOperators();
        }
      });
    }

    // PIC Operator change: exclude chosen PIC from team member checkboxes immediately
    if (elements.createPicOperator) {
      elements.createPicOperator.addEventListener('change', () => {
        renderTeamCheckboxes();
        syncCreateSubmitButtonState();
      });
    }

    // Modal Create Activity Handlers
    if (elements.btnOpenCreateModal) {
      elements.btnOpenCreateModal.addEventListener('click', () => {
        openCreateModal();
      });
    }

    if (elements.modalCreateCloseBtn) {
      elements.modalCreateCloseBtn.addEventListener('click', () => {
        closeCreateModal();
      });
    }

    if (elements.modalCreateCancelBtn) {
      elements.modalCreateCancelBtn.addEventListener('click', () => {
        closeCreateModal();
      });
    }

    if (elements.modalCreateOpname) {
      elements.modalCreateOpname.addEventListener('click', (e) => {
        if (e.target === elements.modalCreateOpname) {
          closeCreateModal();
        }
      });
    }

    // Modal Form Submission
    if (elements.createOpnameForm) {
      elements.createOpnameForm.addEventListener('submit', handleCreateOpnameSubmit);
    }
  }

  // Reset Filters
  function resetFilters() {
    state.filters.search = '';
    state.filters.warehouse_id = '';
    state.filters.status = '';
    state.filters.period = '';
    state.pagination.page = 1;

    if (elements.searchActivityInput) elements.searchActivityInput.value = '';
    if (elements.filterWarehouse) elements.filterWarehouse.value = '';
    if (elements.filterStatus) elements.filterStatus.value = '';
    if (elements.filterPeriod) elements.filterPeriod.value = '';

    fetchSessions();
    showToast('Filter telah direset.', 'info');
  }

  // Open Modal
  function openCreateModal() {
    if (!elements.modalCreateOpname) return;
    if (elements.createOpnameForm) elements.createOpnameForm.reset();

    // Default date to today
    if (elements.createDate) {
      const today = new Date().toISOString().split('T')[0];
      elements.createDate.value = today;
    }

    // Reset area checkboxes & operator selection state
    if (elements.createAreaCheckboxes) {
      elements.createAreaCheckboxes.style.display = 'none';
      elements.createAreaCheckboxes.innerHTML = '';
    }
    activeOperators = [];
    setOperatorControlsState('no_warehouse');

    elements.modalCreateOpname.classList.add('is-active');
    if (elements.createTitle) elements.createTitle.focus();
  }

  // Close Modal
  function closeCreateModal() {
    if (!elements.modalCreateOpname) return;
    elements.modalCreateOpname.classList.remove('is-active');
  }

  // Handle Create Opname Submit
  async function handleCreateOpnameSubmit(e) {
    e.preventDefault();

    const title = elements.createTitle ? elements.createTitle.value.trim() : '';
    const warehouseId = elements.createWarehouse ? parseInt(elements.createWarehouse.value, 10) : null;
    const period = elements.createPeriod ? elements.createPeriod.value.trim() : null;
    const date = elements.createDate ? elements.createDate.value : '';
    const notes = elements.createNotes ? elements.createNotes.value.trim() : null;

    if (!title || title.length < 3) {
      showToast('Nama kegiatan minimal 3 karakter.', 'error');
      return;
    }

    if (!warehouseId) {
      showToast('Silakan pilih gudang target.', 'error');
      return;
    }

    if (!date) {
      showToast('Silakan pilih tanggal pelaksanaan.', 'error');
      return;
    }

    // Collect Area IDs
    let area_ids = null;
    if (elements.createAreaSelect && elements.createAreaSelect.value === 'custom') {
      const checkedBoxes = elements.createAreaCheckboxes ? elements.createAreaCheckboxes.querySelectorAll('input[type="checkbox"]:checked') : [];
      area_ids = Array.from(checkedBoxes).map(cb => parseInt(cb.value, 10));
      if (area_ids.length === 0) {
        showToast('Pilih minimal satu area/rak jika memilih opsi "Pilih Area/Rak Tertentu".', 'error');
        return;
      }
    }

    // Collect PIC Operator & Team Members
    const pic_operator_id = elements.createPicOperator && elements.createPicOperator.value ? parseInt(elements.createPicOperator.value, 10) : null;
    if (!pic_operator_id) {
      showToast('Silakan pilih PIC Operator yang memenuhi syarat.', 'error');
      return;
    }
    const teamBoxes = elements.createTeamCheckboxes ? elements.createTeamCheckboxes.querySelectorAll('input[type="checkbox"]:checked') : [];
    const team_member_ids = Array.from(new Set(Array.from(teamBoxes).map(cb => parseInt(cb.value, 10)))).filter(id => id !== pic_operator_id);

    try {
      if (elements.btnSubmitCreateOpname) {
        elements.btnSubmitCreateOpname.disabled = true;
        elements.btnSubmitCreateOpname.textContent = 'Menyimpan...';
      }

      const payload = {
        title,
        warehouse_id: warehouseId,
        area_ids: (area_ids && area_ids.length > 0) ? area_ids : undefined,
        pic_operator_id: pic_operator_id || undefined,
        team_member_ids: team_member_ids.length > 0 ? team_member_ids : undefined,
        period_label: period || undefined,
        opname_date: date,
        notes: notes || undefined
      };

      const res = await window.OSTOCK_API_CONFIG.apiFetch('/opname/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = res && res.data ? res.data : res;

      if (res.ok || (data && data.success)) {
        showToast('Kegiatan stock opname berhasil dibuat!', 'success');
        closeCreateModal();

        // If newly created session ID is returned, navigate to its detail or refresh
        const newId = data.session ? data.session.id : (data.data ? data.data.id : null);
        if (newId) {
          setTimeout(() => {
            window.location.href = `detail-opname.html?id=${newId}`;
          }, 800);
        } else {
          fetchSessions();
        }
      } else {
        throw new Error(data.message || 'Gagal membuat kegiatan opname');
      }
    } catch (err) {
      console.error('Error creating opname session:', err);
      showToast('Gagal: ' + (err.message || 'Terjadi kesalahan sistem'), 'error');
    } finally {
      if (elements.btnSubmitCreateOpname) {
        elements.btnSubmitCreateOpname.textContent = 'Buat Kegiatan';
        syncCreateSubmitButtonState();
      }
    }
  }

  // Initialize Page
  async function init() {
    setupEventListeners();

    await resolveCurrentUser();
    await loadWarehouses();
    setOperatorControlsState('no_warehouse');
    await fetchSessions();

    if (window.OSTOCK_REALTIME) {
      window.OSTOCK_REALTIME.subscribe(
        [
          'opname:created',
          'opname:updated',
          'opname:started',
          'opname:progress-updated',
          'opname:submitted',
          'opname:approved',
          'opname:rejected',
          'opname:returned',
          'approval:updated'
        ],
        () => fetchSessions(),
        { debounceMs: 250 }
      );
      window.OSTOCK_REALTIME.onReconnect(() => fetchSessions());
    }
  }

  // Run on DOM Ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
