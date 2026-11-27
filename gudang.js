/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - GUDANG & AREA MANAGEMENT CONTROLLER
 * 100% Real MySQL + Express REST API via window.OSTOCK_API_CONFIG
 * Zero mock data, strict Role-Based UI (Admin / Operator / Pimpinan),
 * unit-safe stock formatting, URL query state, and multi-area item views.
 * =============================================================================
 */

document.addEventListener('DOMContentLoaded', () => {
  'use strict';

  const API_CONFIG = window.OSTOCK_API_CONFIG;
  if (!API_CONFIG || typeof API_CONFIG.apiFetch !== 'function') {
    console.error('OSTOCK_API_CONFIG unavailable. Pastikan api-config.js dimuat sebelum gudang.js.');
    return;
  }

  const { apiFetch, ENDPOINTS, setCsrfToken } = API_CONFIG;

  const ITEMS_PER_PAGE = 10;

  // Layout & Navigation Elements
  const appLayout = document.getElementById('appLayout');
  const sidebarDrawer = document.getElementById('sidebarDrawer');
  const sidebarOverlay = document.getElementById('sidebarOverlay');
  const hamburgerBtn = document.getElementById('hamburgerBtn');
  const sidebarCloseBtn = document.getElementById('sidebarCloseBtn');
  const notificationBtn = document.getElementById('notificationBtn');
  const notificationDropdown = document.getElementById('notificationDropdown');
  const userProfileBtn = document.getElementById('userProfileBtn');
  const userDropdown = document.getElementById('userDropdown');
  const logoutBtn = document.getElementById('logoutBtn');
  const navUserName = document.getElementById('navUserName');
  const navUserRole = document.getElementById('navUserRole');
  const dropdownUserFullname = document.getElementById('dropdownUserFullname');
  const dropdownUserEmail = document.getElementById('dropdownUserEmail');
  const navManageUserItem = document.getElementById('navManageUserItem');

  // Banners
  const gudangErrorBanner = document.getElementById('gudangErrorBanner');
  const gudangErrorText = document.getElementById('gudangErrorText');
  const btnRetryGudang = document.getElementById('btnRetryGudang');
  const operatorScopeBanner = document.getElementById('operatorScopeBanner');
  const operatorScopeText = document.getElementById('operatorScopeText');

  // Views
  const warehouseListView = document.getElementById('warehouseListView');
  const warehouseDetailView = document.getElementById('warehouseDetailView');

  // Summary Cards
  const statTotalWarehouses = document.getElementById('statTotalWarehouses');
  const statTotalAreas = document.getElementById('statTotalAreas');
  const statUniqueItems = document.getElementById('statUniqueItems');
  const statCheckedAreas = document.getElementById('statCheckedAreas');
  const statCheckedAreasUnit = document.getElementById('statCheckedAreasUnit');

  // List View Controls
  const warehouseSearchInput = document.getElementById('warehouseSearchInput');
  const warehouseStatusFilter = document.getElementById('warehouseStatusFilter');
  const btnTambahGudang = document.getElementById('btnTambahGudang');
  const warehouseTableBody = document.getElementById('warehouseTableBody');
  const warehousePaginationInfo = document.getElementById('warehousePaginationInfo');
  const warehousePaginationControls = document.getElementById('warehousePaginationControls');

  // Detail View Controls
  const btnBackToWarehouses = document.getElementById('btnBackToWarehouses');
  const detailWhName = document.getElementById('detailWhName');
  const detailWhStatusBadge = document.getElementById('detailWhStatusBadge');
  const detailWhCode = document.getElementById('detailWhCode');
  const detailWhTotalAreas = document.getElementById('detailWhTotalAreas');
  const detailWhTotalItems = document.getElementById('detailWhTotalItems');
  const detailWhDescription = document.getElementById('detailWhDescription');

  // Tabs
  const tabBtnAreas = document.getElementById('tabBtnAreas');
  const tabBtnItems = document.getElementById('tabBtnItems');
  const tabPanelAreas = document.getElementById('tabPanelAreas');
  const tabPanelItems = document.getElementById('tabPanelItems');

  // Tab 1: Areas
  const areaSearchInput = document.getElementById('areaSearchInput');
  const areaStatusFilter = document.getElementById('areaStatusFilter');
  const btnTambahArea = document.getElementById('btnTambahArea');
  const areaTableBody = document.getElementById('areaTableBody');
  const areaPaginationInfo = document.getElementById('areaPaginationInfo');
  const areaPaginationControls = document.getElementById('areaPaginationControls');

  // Tab 2: Warehouse Items
  const whItemSearchInput = document.getElementById('whItemSearchInput');
  const whItemAreaFilter = document.getElementById('whItemAreaFilter');
  const whItemStatusFilter = document.getElementById('whItemStatusFilter');
  const whItemsTableBody = document.getElementById('whItemsTableBody');
  const whItemsPaginationInfo = document.getElementById('whItemsPaginationInfo');
  const whItemsPaginationControls = document.getElementById('whItemsPaginationControls');

  // Modal 1: Add/Edit Warehouse
  const warehouseModalBackdrop = document.getElementById('warehouseModalBackdrop');
  const warehouseModalTitle = document.getElementById('warehouseModalTitle');
  const warehouseModalCloseBtn = document.getElementById('warehouseModalCloseBtn');
  const warehouseForm = document.getElementById('warehouseForm');
  const warehouseIdInput = document.getElementById('warehouseIdInput');
  const warehouseModalError = document.getElementById('warehouseModalError');
  const inputWhCode = document.getElementById('inputWhCode');
  const inputWhName = document.getElementById('inputWhName');
  const inputWhDesc = document.getElementById('inputWhDesc');
  const inputWhStatus = document.getElementById('inputWhStatus');
  const errorWhCode = document.getElementById('errorWhCode');
  const errorWhName = document.getElementById('errorWhName');
  const errorWhDesc = document.getElementById('errorWhDesc');
  const errorWhStatus = document.getElementById('errorWhStatus');
  const warehouseCancelBtn = document.getElementById('warehouseCancelBtn');
  const warehouseSubmitBtn = document.getElementById('warehouseSubmitBtn');

  // Modal 2: Add/Edit Area
  const areaModalBackdrop = document.getElementById('areaModalBackdrop');
  const areaModalTitle = document.getElementById('areaModalTitle');
  const areaModalCloseBtn = document.getElementById('areaModalCloseBtn');
  const areaForm = document.getElementById('areaForm');
  const areaIdInput = document.getElementById('areaIdInput');
  const areaModalError = document.getElementById('areaModalError');
  const inputAreaWarehouse = document.getElementById('inputAreaWarehouse');
  const inputAreaCode = document.getElementById('inputAreaCode');
  const inputAreaName = document.getElementById('inputAreaName');
  const inputAreaDesc = document.getElementById('inputAreaDesc');
  const inputAreaStatus = document.getElementById('inputAreaStatus');
  const errorAreaWarehouse = document.getElementById('errorAreaWarehouse');
  const errorAreaCode = document.getElementById('errorAreaCode');
  const errorAreaName = document.getElementById('errorAreaName');
  const errorAreaDesc = document.getElementById('errorAreaDesc');
  const errorAreaStatus = document.getElementById('errorAreaStatus');
  const areaCancelBtn = document.getElementById('areaCancelBtn');
  const areaSubmitBtn = document.getElementById('areaSubmitBtn');

  // Modal 3: Area Detail Items
  const areaDetailModalBackdrop = document.getElementById('areaDetailModalBackdrop');
  const areaDetailCloseBtn = document.getElementById('areaDetailCloseBtn');
  const areaDetailCloseFooterBtn = document.getElementById('areaDetailCloseFooterBtn');
  const areaDetailLocationText = document.getElementById('areaDetailLocationText');
  const areaDetailName = document.getElementById('areaDetailName');
  const areaDetailStatus = document.getElementById('areaDetailStatus');
  const areaDetailDesc = document.getElementById('areaDetailDesc');
  const areaDetailSkuCount = document.getElementById('areaDetailSkuCount');
  const areaDetailTotalStock = document.getElementById('areaDetailTotalStock');
  const areaDetailError = document.getElementById('areaDetailError');
  const areaDetailSearchInput = document.getElementById('areaDetailSearchInput');
  const areaDetailStatusFilter = document.getElementById('areaDetailStatusFilter');
  const areaDetailTableBody = document.getElementById('areaDetailTableBody');
  const areaDetailPaginationInfo = document.getElementById('areaDetailPaginationInfo');
  const areaDetailPaginationControls = document.getElementById('areaDetailPaginationControls');

  const toastContainer = document.getElementById('toastContainer');

  // Application State
  const state = {
    currentUser: null,
    isAdmin: false,
    userRole: '',
    activeView: 'list', // 'list' | 'detail'
    selectedWarehouseId: null,
    selectedWarehouse: null,
    activeTab: 'areas', // 'areas' | 'items'

    // List view state
    warehouses: [],
    allWarehousesCatalog: [],
    whPage: 1,
    whSearch: '',
    whStatus: 'all',

    // Detail Areas tab state
    areas: [],
    areaPage: 1,
    areaSearch: '',
    areaStatus: 'all',

    // Detail Items tab state
    whItems: [],
    whItemPage: 1,
    whItemSearch: '',
    whItemAreaId: '',
    whItemStatus: 'active',

    // Area Detail Modal state
    selectedAreaId: null,
    areaDetailPage: 1,
    areaDetailSearch: '',
    areaDetailStatus: 'active',

    // Submitting flags
    isSavingWarehouse: false,
    isSavingArea: false
  };

  /* =========================================================================
     1. UTILITIES
     ========================================================================= */
  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function formatNumber(val) {
    const num = Number(val || 0);
    if (!Number.isFinite(num)) return '0';
    return num.toLocaleString('id-ID');
  }

  function formatQuantity(value, allowDecimal = false, precision = 3) {
    const num = Number(value || 0);
    if (!Number.isFinite(num)) return '0';
    if (!allowDecimal || Number.isInteger(num)) {
      return num.toLocaleString('id-ID');
    }
    return num.toLocaleString('id-ID', {
      minimumFractionDigits: 0,
      maximumFractionDigits: Math.min(3, Math.max(0, Number(precision) || 2))
    });
  }

  function showToast(message, type = 'success') {
    if (!toastContainer) return;
    const toast = document.createElement('div');
    toast.className = `toast toast-${type === 'error' ? 'error' : 'success'}`;
    toast.textContent = message;
    toastContainer.appendChild(toast);
    setTimeout(() => {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, 3600);
  }

  function showErrorBanner(msg) {
    if (!gudangErrorBanner || !gudangErrorText) return;
    gudangErrorText.textContent = msg || 'Terjadi kesalahan saat berkomunikasi dengan server.';
    gudangErrorBanner.style.display = 'flex';
  }

  function hideErrorBanner() {
    if (gudangErrorBanner) gudangErrorBanner.style.display = 'none';
  }

  function debounce(fn, wait = 260) {
    let timer = null;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), wait);
    };
  }

  function buildPagination(infoEl, controlsEl, pagination, onPageChange) {
    const page = Number((pagination && pagination.page) || 1);
    const limit = Number((pagination && pagination.limit) || ITEMS_PER_PAGE);
    const totalItems = Number((pagination && pagination.totalItems) || 0);
    const totalPages = Math.max(1, Number((pagination && pagination.totalPages) || 1));

    if (infoEl) {
      if (totalItems === 0) {
        infoEl.textContent = 'Menampilkan 0 data';
      } else {
        const start = (page - 1) * limit + 1;
        const end = Math.min(totalItems, page * limit);
        infoEl.textContent = `Menampilkan ${start} - ${end} dari ${formatNumber(totalItems)} data`;
      }
    }

    if (!controlsEl) return;
    controlsEl.innerHTML = '';

    const createBtn = (label, targetPage, disabled = false, isActive = false, ariaLabel = '') => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `page-btn${isActive ? ' active' : ''}`;
      btn.textContent = label;
      btn.disabled = disabled;
      if (ariaLabel) btn.setAttribute('aria-label', ariaLabel);
      if (!disabled && !isActive) {
        btn.addEventListener('click', () => onPageChange(targetPage));
      }
      return btn;
    };

    controlsEl.appendChild(createBtn('‹', page - 1, page <= 1, false, 'Halaman sebelumnya'));

    const maxVisible = 5;
    let startPage = Math.max(1, page - 2);
    let endPage = Math.min(totalPages, startPage + maxVisible - 1);
    if (endPage - startPage + 1 < maxVisible) {
      startPage = Math.max(1, endPage - maxVisible + 1);
    }

    for (let p = startPage; p <= endPage; p += 1) {
      controlsEl.appendChild(createBtn(String(p), p, false, p === page, `Halaman ${p}`));
    }

    controlsEl.appendChild(createBtn('›', page + 1, page >= totalPages, false, 'Halaman berikutnya'));
  }

  /* =========================================================================
     2. SIDEBAR, NAVBAR & SESSION NAVIGATION (Delegated to Unified window.OSTOCK_SIDEBAR)
     ========================================================================= */
  function setSidebarOpen(isOpen) {
    if (window.OSTOCK_SIDEBAR) {
      window.OSTOCK_SIDEBAR.applyState(isOpen, true);
    }
  }

  if (notificationBtn && notificationDropdown) {
    notificationBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (userDropdown) userDropdown.classList.remove('active', 'is-open');
      notificationDropdown.classList.toggle('active');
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
        await apiFetch(ENDPOINTS.auth.logout, { method: 'POST', body: {} });
      } catch (_err) {
        // Redirect unconditionally after logout attempt
      }
      window.location.href = 'index.html';
    });
  }

  /* =========================================================================
     3. ROLE PERMISSIONS & URL ROUTING STATE
     ========================================================================= */
  function applyRolePermissions(user) {
    const role = String((user && user.role) || '').trim().toLowerCase();
    state.userRole = role;
    state.isAdmin = role === 'admin';

    if (navManageUserItem) {
      navManageUserItem.style.display = state.isAdmin ? 'block' : 'none';
    }

    if (btnTambahGudang) {
      btnTambahGudang.style.display = state.isAdmin ? 'inline-flex' : 'none';
    }

    if (btnTambahArea) {
      btnTambahArea.style.display = state.isAdmin ? 'inline-flex' : 'none';
    }

    if (operatorScopeBanner && operatorScopeText) {
      if (role === 'operator') {
        const assigned = String(user.area_gudang || '').trim();
        operatorScopeText.textContent = assigned
          ? `Mode Operator (Baca): Menampilkan gudang dan area yang ditugaskan kepada Anda (${assigned}).`
          : 'Akun Operator Anda belum memiliki penugasan gudang. Hubungi Admin untuk mengatur Area / Gudang.';
        operatorScopeBanner.style.display = 'flex';
      } else if (role === 'pimpinan') {
        operatorScopeText.textContent =
          'Mode Pimpinan (Baca): Anda dapat memantau seluruh daftar gudang, area/rak, dan stok barang.';
        operatorScopeBanner.style.display = 'flex';
      } else {
        operatorScopeBanner.style.display = 'none';
      }
    }
  }

  function readUrlRoute() {
    const params = new URLSearchParams(window.location.search);
    const idRaw = params.get('id');
    const tabRaw = params.get('tab');
    const parsedId = idRaw && /^\d+$/.test(idRaw) ? Number(idRaw) : null;
    const validTab = tabRaw === 'items' ? 'items' : 'areas';
    return { warehouseId: parsedId, tab: validTab };
  }

  function updateUrlRoute(warehouseId, tab = 'areas', replace = false) {
    const url = new URL(window.location.href);
    if (warehouseId) {
      url.searchParams.set('id', String(warehouseId));
      url.searchParams.set('tab', tab);
    } else {
      url.searchParams.delete('id');
      url.searchParams.delete('tab');
    }
    const method = replace ? 'replaceState' : 'pushState';
    window.history[method]({ warehouseId: warehouseId || null, tab }, '', url.toString());
  }

  function switchView(view, warehouseId = null, tab = 'areas') {
    state.activeView = view;
    state.selectedWarehouseId = warehouseId;
    state.activeTab = tab === 'items' ? 'items' : 'areas';

    if (view === 'detail' && warehouseId) {
      warehouseListView.classList.add('is-hidden');
      warehouseDetailView.classList.remove('is-hidden');
      setActiveDetailTab(state.activeTab, false);
    } else {
      warehouseDetailView.classList.add('is-hidden');
      warehouseListView.classList.remove('is-hidden');
    }
  }

  /* =========================================================================
     4. WAREHOUSE LIST VIEW DATA & RENDERING
     ========================================================================= */
  async function fetchWarehouseSummary() {
    const res = await apiFetch(ENDPOINTS.master.warehouseSummary);
    if (!res.ok || !res.data || !res.data.summary) {
      throw new Error((res.data && res.data.message) || 'Gagal memuat ringkasan gudang.');
    }
    const summary = res.data.summary;
    if (statTotalWarehouses) statTotalWarehouses.textContent = formatNumber(summary.total_warehouses);
    if (statTotalAreas) statTotalAreas.textContent = formatNumber(summary.total_areas);
    if (statUniqueItems) statUniqueItems.textContent = formatNumber(summary.unique_items_count);

    if (statCheckedAreas && statCheckedAreasUnit) {
      const checked = summary.checked_areas || {};
      if (checked.available) {
        statCheckedAreas.classList.remove('is-text');
        statCheckedAreas.textContent = `${formatNumber(checked.checked_count)} / ${formatNumber(checked.total_count)}`;
        statCheckedAreasUnit.textContent = checked.period_label
          ? `area (${checked.period_label})`
          : 'area';
      } else {
        statCheckedAreas.classList.add('is-text');
        statCheckedAreas.textContent = 'Belum tersedia';
        statCheckedAreasUnit.textContent = 'belum ada data opname area';
      }
    }
  }

  async function fetchWarehouses() {
    if (!warehouseTableBody) return;
    warehouseTableBody.innerHTML =
      '<tr><td colspan="7" class="table-state-cell">Memuat data gudang...</td></tr>';

    const params = new URLSearchParams({
      page: String(state.whPage),
      limit: String(ITEMS_PER_PAGE),
      status: state.whStatus
    });
    if (state.whSearch) {
      params.set('search', state.whSearch);
    }

    const res = await apiFetch(`${ENDPOINTS.master.warehouses}?${params.toString()}`);
    if (!res.ok || !res.data || !Array.isArray(res.data.warehouses)) {
      const msg = (res.data && res.data.message) || 'Gagal memuat daftar gudang.';
      warehouseTableBody.innerHTML = `<tr><td colspan="7" class="table-state-cell">${escapeHtml(msg)}</td></tr>`;
      throw new Error(msg);
    }

    state.warehouses = res.data.warehouses;
    renderWarehouseTable(res.data.warehouses, res.data.pagination);
  }

  async function refreshAllWarehousesCatalog() {
    const res = await apiFetch(`${ENDPOINTS.master.warehouses}?status=all&limit=100`);
    if (res.ok && res.data && Array.isArray(res.data.warehouses)) {
      state.allWarehousesCatalog = res.data.warehouses;
    }
  }

  function renderWarehouseTable(warehouses, pagination) {
    if (!warehouseTableBody) return;
    if (!warehouses || warehouses.length === 0) {
      const emptyMsg =
        state.userRole === 'operator' && !(state.currentUser && state.currentUser.area_gudang)
          ? 'Belum ada gudang yang ditugaskan untuk akun Operator ini.'
          : 'Tidak ada data gudang yang sesuai filter.';
      warehouseTableBody.innerHTML = `<tr><td colspan="7" class="table-state-cell">${escapeHtml(emptyMsg)}</td></tr>`;
      buildPagination(warehousePaginationInfo, warehousePaginationControls, pagination, (nextPage) => {
        state.whPage = nextPage;
        loadListViewData();
      });
      return;
    }

    const offset = ((pagination && pagination.page ? pagination.page : 1) - 1) * ITEMS_PER_PAGE;
    warehouseTableBody.innerHTML = warehouses
      .map((wh, index) => {
        const statusHtml = wh.is_active
          ? '<span class="status-pill status-pill-active">Aktif</span>'
          : '<span class="status-pill status-pill-inactive">Nonaktif</span>';
        const descHtml = wh.description
          ? `<span class="wh-name-sub">${escapeHtml(wh.description)}</span>`
          : '';
        const editBtnHtml = state.isAdmin
          ? `<button type="button" class="btn-row-edit" data-action="edit-wh" data-id="${Number(wh.id)}">Edit</button>`
          : '';

        return `
          <tr>
            <td class="col-no">${offset + index + 1}</td>
            <td class="col-kode">${escapeHtml(wh.code)}</td>
            <td class="col-nama">
              <div class="wh-name-cell">
                <span class="wh-name-primary">${escapeHtml(wh.name)}</span>
                ${descHtml}
              </div>
            </td>
            <td class="col-num">${formatNumber(wh.active_area_count)}</td>
            <td class="col-num">${formatNumber(wh.sku_count)}</td>
            <td class="col-status">${statusHtml}</td>
            <td class="col-aksi">
              <div class="row-actions-group">
                <button type="button" class="btn-row-detail" data-action="detail-wh" data-id="${Number(wh.id)}">Detail</button>
                ${editBtnHtml}
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    buildPagination(warehousePaginationInfo, warehousePaginationControls, pagination, (nextPage) => {
      state.whPage = nextPage;
      loadListViewData();
    });
  }

  async function loadListViewData() {
    try {
      hideErrorBanner();
      await Promise.all([fetchWarehouseSummary(), fetchWarehouses()]);
    } catch (err) {
      showErrorBanner(err.message || 'Gagal memuat halaman Gudang.');
    }
  }

  /* =========================================================================
     5. DETAIL GUDANG VIEW (INFO + AREAS TAB + ITEMS TAB)
     ========================================================================= */
  function setActiveDetailTab(tabName, shouldFetch = true) {
    const cleanTab = tabName === 'items' ? 'items' : 'areas';
    state.activeTab = cleanTab;

    if (tabBtnAreas && tabBtnItems && tabPanelAreas && tabPanelItems) {
      const isAreas = cleanTab === 'areas';
      tabBtnAreas.classList.toggle('active', isAreas);
      tabBtnAreas.setAttribute('aria-selected', isAreas ? 'true' : 'false');
      tabBtnItems.classList.toggle('active', !isAreas);
      tabBtnItems.setAttribute('aria-selected', !isAreas ? 'true' : 'false');

      tabPanelAreas.classList.toggle('is-hidden', !isAreas);
      tabPanelItems.classList.toggle('is-hidden', isAreas);
    }

    if (state.selectedWarehouseId) {
      updateUrlRoute(state.selectedWarehouseId, cleanTab, true);
      if (shouldFetch) {
        if (cleanTab === 'areas') {
          fetchWarehouseAreas().catch((err) => showErrorBanner(err.message));
        } else {
          fetchWarehouseItems().catch((err) => showErrorBanner(err.message));
        }
      }
    }
  }

  async function fetchWarehouseDetail(warehouseId) {
    const res = await apiFetch(ENDPOINTS.master.warehouseById(warehouseId));
    if (!res.ok || !res.data || !res.data.warehouse) {
      const err = new Error((res.data && res.data.message) || 'Gagal memuat detail gudang.');
      err.status = res.status;
      throw err;
    }

    const wh = res.data.warehouse;
    state.selectedWarehouse = wh;

    if (detailWhName) detailWhName.textContent = wh.name || '-';
    if (detailWhCode) detailWhCode.textContent = wh.code || '-';
    if (detailWhTotalAreas) detailWhTotalAreas.textContent = formatNumber(wh.area_count);
    if (detailWhTotalItems) detailWhTotalItems.textContent = formatNumber(wh.sku_count);
    if (detailWhDescription) detailWhDescription.textContent = wh.description || '-';

    if (detailWhStatusBadge) {
      detailWhStatusBadge.textContent = wh.is_active ? 'Aktif' : 'Nonaktif';
      detailWhStatusBadge.className = `status-pill ${
        wh.is_active ? 'status-pill-active' : 'status-pill-inactive'
      }`;
    }
  }

  function renderAreaStockCell(area) {
    const units = Array.isArray(area.stock_by_unit) ? area.stock_by_unit : [];
    if (units.length === 0) {
      return '<span class="col-num">0</span>';
    }
    if (units.length === 1) {
      return `<span class="col-num">${escapeHtml(units[0].label)}</span>`;
    }
    // Strictly never sum mixed units: display each unit chip side-by-side
    const chips = units
      .map((u) => `<span class="stock-unit-chip">${escapeHtml(u.label)}</span>`)
      .join('');
    return `<div class="stock-summary-cell" title="${escapeHtml(area.total_stock_display || '')}">${chips}</div>`;
  }

  async function fetchWarehouseAreas() {
    if (!state.selectedWarehouseId || !areaTableBody) return;
    areaTableBody.innerHTML =
      '<tr><td colspan="7" class="table-state-cell">Memuat daftar area/rak...</td></tr>';

    const params = new URLSearchParams({
      page: String(state.areaPage),
      limit: String(ITEMS_PER_PAGE),
      status: state.areaStatus
    });
    if (state.areaSearch) {
      params.set('search', state.areaSearch);
    }

    const res = await apiFetch(
      `${ENDPOINTS.master.warehouseAreas(state.selectedWarehouseId)}?${params.toString()}`
    );
    if (!res.ok || !res.data || !Array.isArray(res.data.areas)) {
      const msg = (res.data && res.data.message) || 'Gagal memuat daftar area/rak.';
      areaTableBody.innerHTML = `<tr><td colspan="7" class="table-state-cell">${escapeHtml(msg)}</td></tr>`;
      throw new Error(msg);
    }

    state.areas = res.data.areas;
    const pagination = res.data.pagination;

    if (state.areas.length === 0) {
      areaTableBody.innerHTML =
        '<tr><td colspan="7" class="table-state-cell">Belum ada area/rak yang sesuai filter di gudang ini.</td></tr>';
      buildPagination(areaPaginationInfo, areaPaginationControls, pagination, (nextPage) => {
        state.areaPage = nextPage;
        fetchWarehouseAreas().catch((err) => showErrorBanner(err.message));
      });
      return;
    }

    const offset = ((pagination && pagination.page ? pagination.page : 1) - 1) * ITEMS_PER_PAGE;
    areaTableBody.innerHTML = state.areas
      .map((area, index) => {
        const statusHtml = area.is_active
          ? '<span class="status-pill status-pill-active">Aktif</span>'
          : '<span class="status-pill status-pill-inactive">Nonaktif</span>';
        const descHtml = area.description
          ? `<span class="wh-name-sub">${escapeHtml(area.description)}</span>`
          : '';
        const editBtnHtml = state.isAdmin
          ? `<button type="button" class="btn-row-edit" data-action="edit-area" data-id="${Number(area.id)}">Edit</button>`
          : '';

        return `
          <tr>
            <td class="col-no">${offset + index + 1}</td>
            <td class="col-kode">${escapeHtml(area.code)}</td>
            <td class="col-nama">
              <div class="wh-name-cell">
                <span class="wh-name-primary">${escapeHtml(area.name)}</span>
                ${descHtml}
              </div>
            </td>
            <td class="col-num">${formatNumber(area.sku_count)}</td>
            <td class="col-stock">${renderAreaStockCell(area)}</td>
            <td class="col-status">${statusHtml}</td>
            <td class="col-aksi">
              <div class="row-actions-group">
                <button type="button" class="btn-row-detail" data-action="detail-area" data-id="${Number(area.id)}">Detail</button>
                ${editBtnHtml}
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    buildPagination(areaPaginationInfo, areaPaginationControls, pagination, (nextPage) => {
      state.areaPage = nextPage;
      fetchWarehouseAreas().catch((err) => showErrorBanner(err.message));
    });
  }

  function populateWarehouseItemAreaFilter(areasList) {
    if (!whItemAreaFilter) return;
    const prevValue = state.whItemAreaId;
    whItemAreaFilter.innerHTML = '<option value="">Semua Area / Rak</option>';
    (areasList || []).forEach((area) => {
      const opt = document.createElement('option');
      opt.value = String(area.id);
      opt.textContent = `${area.code} - ${area.name}${area.is_active ? '' : ' (Nonaktif)'}`;
      whItemAreaFilter.appendChild(opt);
    });
    if (prevValue && Array.from(whItemAreaFilter.options).some((o) => o.value === prevValue)) {
      whItemAreaFilter.value = prevValue;
    } else {
      whItemAreaFilter.value = '';
      state.whItemAreaId = '';
    }
  }

  async function fetchWarehouseItems() {
    if (!state.selectedWarehouseId || !whItemsTableBody) return;
    whItemsTableBody.innerHTML =
      '<tr><td colspan="7" class="table-state-cell">Memuat daftar barang...</td></tr>';

    const params = new URLSearchParams({
      page: String(state.whItemPage),
      limit: String(ITEMS_PER_PAGE),
      status: state.whItemStatus
    });
    if (state.whItemSearch) params.set('search', state.whItemSearch);
    if (state.whItemAreaId) params.set('area_id', state.whItemAreaId);

    const res = await apiFetch(
      `${ENDPOINTS.master.warehouseItems(state.selectedWarehouseId)}?${params.toString()}`
    );
    if (!res.ok || !res.data || !Array.isArray(res.data.items)) {
      const msg = (res.data && res.data.message) || 'Gagal memuat daftar barang gudang.';
      whItemsTableBody.innerHTML = `<tr><td colspan="7" class="table-state-cell">${escapeHtml(msg)}</td></tr>`;
      throw new Error(msg);
    }

    populateWarehouseItemAreaFilter(res.data.areas_filter || []);
    state.whItems = res.data.items;
    const pagination = res.data.pagination;

    if (state.whItems.length === 0) {
      whItemsTableBody.innerHTML =
        '<tr><td colspan="7" class="table-state-cell">Belum ada stok barang yang sesuai filter di gudang ini.</td></tr>';
      buildPagination(whItemsPaginationInfo, whItemsPaginationControls, pagination, (nextPage) => {
        state.whItemPage = nextPage;
        fetchWarehouseItems().catch((err) => showErrorBanner(err.message));
      });
      return;
    }

    const offset = ((pagination && pagination.page ? pagination.page : 1) - 1) * ITEMS_PER_PAGE;
    whItemsTableBody.innerHTML = state.whItems
      .map((item, index) => {
        const qtyStr = formatQuantity(item.quantity, item.allow_decimal, item.decimal_precision);
        const unitShort = String(item.unit_code || item.unit_name || '').toLowerCase();
        const multiAreaNote =
          Number(item.warehouse_area_locations_count || 1) > 1
            ? `<span class="stock-multi-sub">Total gudang: ${escapeHtml(
                formatQuantity(item.warehouse_total_qty, item.allow_decimal, item.decimal_precision)
              )} ${escapeHtml(unitShort)} (${Number(item.warehouse_area_locations_count)} area)</span>`
            : '';
        const itemInactiveBadge = item.item_is_active
          ? ''
          : ' <span class="status-pill status-pill-inactive">Arsip</span>';

        return `
          <tr>
            <td class="col-no">${offset + index + 1}</td>
            <td class="col-kode">${escapeHtml(item.item_code)}</td>
            <td class="col-nama">
              <div class="wh-name-cell">
                <span class="wh-name-primary">${escapeHtml(item.item_name)}${itemInactiveBadge}</span>
                <span class="wh-name-sub">${escapeHtml(item.category_name)}</span>
              </div>
            </td>
            <td class="col-barcode">${item.barcode ? escapeHtml(item.barcode) : '-'}</td>
            <td class="col-area">${escapeHtml(item.area_code)} - ${escapeHtml(item.area_name)}</td>
            <td class="col-satuan">${escapeHtml(item.unit_name || item.unit_code)}</td>
            <td class="col-num">
              <span>${escapeHtml(qtyStr)}</span>
              ${multiAreaNote}
            </td>
          </tr>
        `;
      })
      .join('');

    buildPagination(whItemsPaginationInfo, whItemsPaginationControls, pagination, (nextPage) => {
      state.whItemPage = nextPage;
      fetchWarehouseItems().catch((err) => showErrorBanner(err.message));
    });
  }

  async function openWarehouseDetail(warehouseId, tab = 'areas', pushHistory = true) {
    state.areaPage = 1;
    state.areaSearch = '';
    state.areaStatus = 'all';
    if (areaSearchInput) areaSearchInput.value = '';
    if (areaStatusFilter) areaStatusFilter.value = 'all';

    state.whItemPage = 1;
    state.whItemSearch = '';
    state.whItemAreaId = '';
    state.whItemStatus = 'active';
    if (whItemSearchInput) whItemSearchInput.value = '';
    if (whItemAreaFilter) whItemAreaFilter.value = '';
    if (whItemStatusFilter) whItemStatusFilter.value = 'active';

    switchView('detail', warehouseId, tab);
    if (pushHistory) {
      updateUrlRoute(warehouseId, tab, false);
    }

    try {
      hideErrorBanner();
      await fetchWarehouseDetail(warehouseId);
      if (state.activeTab === 'items') {
        await fetchWarehouseItems();
      } else {
        await fetchWarehouseAreas();
      }
    } catch (err) {
      showErrorBanner(err.message || 'Gagal membuka detail gudang.');
      if (err.status === 403 || err.status === 404) {
        switchView('list', null);
        updateUrlRoute(null, 'areas', true);
        await loadListViewData();
      }
    }
  }

  /* =========================================================================
     6. MODAL 1: TAMBAH / EDIT GUDANG
     ========================================================================= */
  function clearWarehouseFormErrors() {
    [inputWhCode, inputWhName, inputWhDesc, inputWhStatus].forEach((el) => {
      if (el) el.classList.remove('is-invalid');
    });
    [errorWhCode, errorWhName, errorWhDesc, errorWhStatus].forEach((el) => {
      if (el) el.textContent = '';
    });
    if (warehouseModalError) {
      warehouseModalError.textContent = '';
      warehouseModalError.style.display = 'none';
    }
  }

  function openWarehouseModal(mode = 'add', warehouseObj = null) {
    if (!state.isAdmin || !warehouseModalBackdrop) return;
    clearWarehouseFormErrors();

    const isEdit = mode === 'edit' && warehouseObj;
    if (warehouseModalTitle) {
      warehouseModalTitle.textContent = isEdit ? 'Edit Gudang' : 'Tambah Gudang';
    }
    if (warehouseSubmitBtn) {
      warehouseSubmitBtn.textContent = isEdit ? 'Simpan Perubahan' : 'Simpan Gudang';
    }

    if (warehouseIdInput) warehouseIdInput.value = isEdit ? String(warehouseObj.id) : '';
    if (inputWhCode) inputWhCode.value = isEdit ? String(warehouseObj.code || '') : '';
    if (inputWhName) inputWhName.value = isEdit ? String(warehouseObj.name || '') : '';
    if (inputWhDesc) inputWhDesc.value = isEdit ? String(warehouseObj.description || '') : '';
    if (inputWhStatus) inputWhStatus.value = isEdit ? (warehouseObj.is_active ? '1' : '0') : '1';

    warehouseModalBackdrop.style.display = 'flex';
    setTimeout(() => {
      if (inputWhCode) inputWhCode.focus();
    }, 30);
  }

  function closeWarehouseModal() {
    if (warehouseModalBackdrop) warehouseModalBackdrop.style.display = 'none';
  }

  function applyWarehouseServerError(resData) {
    const code = resData && resData.code;
    const message = (resData && resData.message) || 'Gagal menyimpan data gudang.';
    const fieldErrors = Array.isArray(resData && resData.errors) ? resData.errors : [];

    let mappedAnyField = false;
    fieldErrors.forEach((fe) => {
      if (fe.field === 'code') {
        if (inputWhCode) inputWhCode.classList.add('is-invalid');
        if (errorWhCode) errorWhCode.textContent = fe.message;
        mappedAnyField = true;
      } else if (fe.field === 'name') {
        if (inputWhName) inputWhName.classList.add('is-invalid');
        if (errorWhName) errorWhName.textContent = fe.message;
        mappedAnyField = true;
      } else if (fe.field === 'description') {
        if (inputWhDesc) inputWhDesc.classList.add('is-invalid');
        if (errorWhDesc) errorWhDesc.textContent = fe.message;
        mappedAnyField = true;
      } else if (fe.field === 'is_active') {
        if (inputWhStatus) inputWhStatus.classList.add('is-invalid');
        if (errorWhStatus) errorWhStatus.textContent = fe.message;
        mappedAnyField = true;
      }
    });

    if (code === 'WAREHOUSE_CODE_EXISTS' || (code === 'DUPLICATE_WAREHOUSE' && !mappedAnyField && /kode/i.test(message))) {
      if (inputWhCode) inputWhCode.classList.add('is-invalid');
      if (errorWhCode) errorWhCode.textContent = message;
      mappedAnyField = true;
    } else if (code === 'WAREHOUSE_NAME_EXISTS' || (code === 'DUPLICATE_WAREHOUSE' && !mappedAnyField)) {
      if (inputWhName) inputWhName.classList.add('is-invalid');
      if (errorWhName) errorWhName.textContent = message;
      mappedAnyField = true;
    } else if (code === 'WAREHOUSE_HAS_ACTIVE_STOCK') {
      if (inputWhStatus) inputWhStatus.classList.add('is-invalid');
      if (errorWhStatus) errorWhStatus.textContent = 'Nonaktifkan gudang ditolak karena masih memiliki stok aktif.';
      mappedAnyField = true;
    }

    if (warehouseModalError) {
      warehouseModalError.textContent = message;
      warehouseModalError.style.display = mappedAnyField && code !== 'WAREHOUSE_HAS_ACTIVE_STOCK' ? 'none' : 'block';
    }
  }

  async function handleWarehouseSubmit(e) {
    e.preventDefault();
    if (!state.isAdmin || state.isSavingWarehouse) return;

    clearWarehouseFormErrors();

    const id = warehouseIdInput ? warehouseIdInput.value.trim() : '';
    const code = inputWhCode ? inputWhCode.value.trim() : '';
    const name = inputWhName ? inputWhName.value.trim() : '';
    const description = inputWhDesc ? inputWhDesc.value.trim() : '';
    const isActive = inputWhStatus ? inputWhStatus.value === '1' : true;

    let hasClientError = false;
    if (!code) {
      inputWhCode.classList.add('is-invalid');
      errorWhCode.textContent = 'Kode gudang wajib diisi.';
      hasClientError = true;
    } else if (code.length > 50) {
      inputWhCode.classList.add('is-invalid');
      errorWhCode.textContent = 'Kode gudang maksimal 50 karakter.';
      hasClientError = true;
    }

    if (!name) {
      inputWhName.classList.add('is-invalid');
      errorWhName.textContent = 'Nama gudang wajib diisi.';
      hasClientError = true;
    } else if (name.length > 120) {
      inputWhName.classList.add('is-invalid');
      errorWhName.textContent = 'Nama gudang maksimal 120 karakter.';
      hasClientError = true;
    }

    if (description.length > 255) {
      inputWhDesc.classList.add('is-invalid');
      errorWhDesc.textContent = 'Keterangan maksimal 255 karakter.';
      hasClientError = true;
    }

    if (hasClientError) return;

    state.isSavingWarehouse = true;
    if (warehouseSubmitBtn) {
      warehouseSubmitBtn.disabled = true;
      warehouseSubmitBtn.textContent = 'Menyimpan...';
    }

    try {
      const endpoint = id ? ENDPOINTS.master.warehouseById(id) : ENDPOINTS.master.warehouses;
      const method = id ? 'PATCH' : 'POST';
      const res = await apiFetch(endpoint, {
        method,
        body: {
          code,
          name,
          description: description || null,
          is_active: isActive
        }
      });

      if (!res.ok) {
        applyWarehouseServerError(res.data);
        return;
      }

      closeWarehouseModal();
      showToast((res.data && res.data.message) || 'Data gudang berhasil disimpan.', 'success');
      await refreshAllWarehousesCatalog();
      await loadListViewData();
      if (state.activeView === 'detail' && state.selectedWarehouseId) {
        await fetchWarehouseDetail(state.selectedWarehouseId);
      }
    } catch (err) {
      if (warehouseModalError) {
        warehouseModalError.textContent = err.message || 'Gagal menghubungi server.';
        warehouseModalError.style.display = 'block';
      }
    } finally {
      state.isSavingWarehouse = false;
      if (warehouseSubmitBtn) {
        warehouseSubmitBtn.disabled = false;
        warehouseSubmitBtn.textContent = id ? 'Simpan Perubahan' : 'Simpan Gudang';
      }
    }
  }

  /* =========================================================================
     7. MODAL 2: TAMBAH / EDIT AREA / RAK
     ========================================================================= */
  function clearAreaFormErrors() {
    [inputAreaWarehouse, inputAreaCode, inputAreaName, inputAreaDesc, inputAreaStatus].forEach((el) => {
      if (el) el.classList.remove('is-invalid');
    });
    [errorAreaWarehouse, errorAreaCode, errorAreaName, errorAreaDesc, errorAreaStatus].forEach((el) => {
      if (el) el.textContent = '';
    });
    if (areaModalError) {
      areaModalError.textContent = '';
      areaModalError.style.display = 'none';
    }
  }

  async function openAreaModal(mode = 'add', areaObj = null) {
    if (!state.isAdmin || !areaModalBackdrop) return;
    clearAreaFormErrors();

    if (state.allWarehousesCatalog.length === 0) {
      await refreshAllWarehousesCatalog();
    }

    const isEdit = mode === 'edit' && areaObj;
    const targetWarehouseId = isEdit
      ? Number(areaObj.warehouse_id || state.selectedWarehouseId)
      : Number(state.selectedWarehouseId || 0);

    if (inputAreaWarehouse) {
      inputAreaWarehouse.innerHTML = '<option value="">-- Pilih Gudang --</option>';
      state.allWarehousesCatalog.forEach((wh) => {
        const opt = document.createElement('option');
        opt.value = String(wh.id);
        opt.textContent = `${wh.code} - ${wh.name}${wh.is_active ? '' : ' (Nonaktif)'}`;
        inputAreaWarehouse.appendChild(opt);
      });
      if (targetWarehouseId) {
        inputAreaWarehouse.value = String(targetWarehouseId);
      }
      inputAreaWarehouse.disabled = isEdit;
    }

    if (areaModalTitle) {
      areaModalTitle.textContent = isEdit ? 'Edit Area / Rak' : 'Tambah Area / Rak';
    }
    if (areaSubmitBtn) {
      areaSubmitBtn.textContent = isEdit ? 'Simpan Perubahan' : 'Simpan Area';
    }

    if (areaIdInput) areaIdInput.value = isEdit ? String(areaObj.id) : '';
    if (inputAreaCode) inputAreaCode.value = isEdit ? String(areaObj.code || '') : '';
    if (inputAreaName) inputAreaName.value = isEdit ? String(areaObj.name || '') : '';
    if (inputAreaDesc) inputAreaDesc.value = isEdit ? String(areaObj.description || '') : '';
    if (inputAreaStatus) inputAreaStatus.value = isEdit ? (areaObj.is_active ? '1' : '0') : '1';

    areaModalBackdrop.style.display = 'flex';
    setTimeout(() => {
      if (inputAreaCode) inputAreaCode.focus();
    }, 30);
  }

  function closeAreaModal() {
    if (areaModalBackdrop) areaModalBackdrop.style.display = 'none';
  }

  function applyAreaServerError(resData) {
    const code = resData && resData.code;
    const message = (resData && resData.message) || 'Gagal menyimpan data area/rak.';
    const fieldErrors = Array.isArray(resData && resData.errors) ? resData.errors : [];

    let mappedAnyField = false;
    fieldErrors.forEach((fe) => {
      if (fe.field === 'code') {
        if (inputAreaCode) inputAreaCode.classList.add('is-invalid');
        if (errorAreaCode) errorAreaCode.textContent = fe.message;
        mappedAnyField = true;
      } else if (fe.field === 'name') {
        if (inputAreaName) inputAreaName.classList.add('is-invalid');
        if (errorAreaName) errorAreaName.textContent = fe.message;
        mappedAnyField = true;
      } else if (fe.field === 'description') {
        if (inputAreaDesc) inputAreaDesc.classList.add('is-invalid');
        if (errorAreaDesc) errorAreaDesc.textContent = fe.message;
        mappedAnyField = true;
      } else if (fe.field === 'is_active') {
        if (inputAreaStatus) inputAreaStatus.classList.add('is-invalid');
        if (errorAreaStatus) errorAreaStatus.textContent = fe.message;
        mappedAnyField = true;
      }
    });

    if (code === 'AREA_CODE_EXISTS' || (code === 'DUPLICATE_AREA' && !mappedAnyField && /kode/i.test(message))) {
      if (inputAreaCode) inputAreaCode.classList.add('is-invalid');
      if (errorAreaCode) errorAreaCode.textContent = message;
      mappedAnyField = true;
    } else if (code === 'AREA_NAME_EXISTS' || (code === 'DUPLICATE_AREA' && !mappedAnyField)) {
      if (inputAreaName) inputAreaName.classList.add('is-invalid');
      if (errorAreaName) errorAreaName.textContent = message;
      mappedAnyField = true;
    } else if (code === 'AREA_HAS_ACTIVE_STOCK') {
      if (inputAreaStatus) inputAreaStatus.classList.add('is-invalid');
      if (errorAreaStatus) errorAreaStatus.textContent = 'Area masih memiliki stok aktif sehingga tidak dapat dinonaktifkan.';
      mappedAnyField = true;
    }

    if (areaModalError) {
      areaModalError.textContent = message;
      areaModalError.style.display = mappedAnyField && code !== 'AREA_HAS_ACTIVE_STOCK' ? 'none' : 'block';
    }
  }

  async function handleAreaSubmit(e) {
    e.preventDefault();
    if (!state.isAdmin || state.isSavingArea) return;

    clearAreaFormErrors();

    const areaId = areaIdInput ? areaIdInput.value.trim() : '';
    const warehouseId = inputAreaWarehouse ? inputAreaWarehouse.value.trim() : '';
    const code = inputAreaCode ? inputAreaCode.value.trim() : '';
    const name = inputAreaName ? inputAreaName.value.trim() : '';
    const description = inputAreaDesc ? inputAreaDesc.value.trim() : '';
    const isActive = inputAreaStatus ? inputAreaStatus.value === '1' : true;

    let hasClientError = false;
    if (!areaId && !warehouseId) {
      inputAreaWarehouse.classList.add('is-invalid');
      errorAreaWarehouse.textContent = 'Gudang wajib dipilih.';
      hasClientError = true;
    }
    if (!code) {
      inputAreaCode.classList.add('is-invalid');
      errorAreaCode.textContent = 'Kode area/rak wajib diisi.';
      hasClientError = true;
    } else if (code.length > 50) {
      inputAreaCode.classList.add('is-invalid');
      errorAreaCode.textContent = 'Kode area maksimal 50 karakter.';
      hasClientError = true;
    }
    if (!name) {
      inputAreaName.classList.add('is-invalid');
      errorAreaName.textContent = 'Nama area/rak wajib diisi.';
      hasClientError = true;
    } else if (name.length > 120) {
      inputAreaName.classList.add('is-invalid');
      errorAreaName.textContent = 'Nama area maksimal 120 karakter.';
      hasClientError = true;
    }
    if (description.length > 255) {
      inputAreaDesc.classList.add('is-invalid');
      errorAreaDesc.textContent = 'Keterangan maksimal 255 karakter.';
      hasClientError = true;
    }

    if (hasClientError) return;

    state.isSavingArea = true;
    if (areaSubmitBtn) {
      areaSubmitBtn.disabled = true;
      areaSubmitBtn.textContent = 'Menyimpan...';
    }

    try {
      const endpoint = areaId
        ? ENDPOINTS.master.areaById(areaId)
        : ENDPOINTS.master.warehouseAreas(warehouseId);
      const method = areaId ? 'PATCH' : 'POST';

      const res = await apiFetch(endpoint, {
        method,
        body: {
          code,
          name,
          description: description || null,
          is_active: isActive
        }
      });

      if (!res.ok) {
        applyAreaServerError(res.data);
        return;
      }

      closeAreaModal();
      showToast((res.data && res.data.message) || 'Data area/rak berhasil disimpan.', 'success');

      if (state.activeView === 'detail' && state.selectedWarehouseId) {
        await Promise.all([
          fetchWarehouseDetail(state.selectedWarehouseId),
          fetchWarehouseAreas()
        ]);
      }
      await fetchWarehouseSummary().catch(() => {});
    } catch (err) {
      if (areaModalError) {
        areaModalError.textContent = err.message || 'Gagal menghubungi server.';
        areaModalError.style.display = 'block';
      }
    } finally {
      state.isSavingArea = false;
      if (areaSubmitBtn) {
        areaSubmitBtn.disabled = false;
        areaSubmitBtn.textContent = areaId ? 'Simpan Perubahan' : 'Simpan Area';
      }
    }
  }

  /* =========================================================================
     8. MODAL 3: DETAIL AREA / RAK (BARANG DI AREA)
     ========================================================================= */
  async function fetchAreaDetailItems() {
    if (!state.selectedAreaId || !areaDetailTableBody) return;
    areaDetailTableBody.innerHTML =
      '<tr><td colspan="8" class="table-state-cell">Memuat daftar barang pada area...</td></tr>';

    if (areaDetailError) {
      areaDetailError.style.display = 'none';
      areaDetailError.textContent = '';
    }

    const params = new URLSearchParams({
      page: String(state.areaDetailPage),
      limit: String(ITEMS_PER_PAGE),
      status: state.areaDetailStatus
    });
    if (state.areaDetailSearch) params.set('search', state.areaDetailSearch);

    const res = await apiFetch(
      `${ENDPOINTS.master.areaItems(state.selectedAreaId)}?${params.toString()}`
    );

    if (!res.ok || !res.data || !res.data.area) {
      const msg = (res.data && res.data.message) || 'Gagal memuat detail area/rak.';
      if (areaDetailError) {
        areaDetailError.textContent = msg;
        areaDetailError.style.display = 'block';
      }
      areaDetailTableBody.innerHTML = `<tr><td colspan="8" class="table-state-cell">${escapeHtml(msg)}</td></tr>`;
      return;
    }

    const area = res.data.area;
    const stockSummary = res.data.stock_summary || {};
    const items = Array.isArray(res.data.items) ? res.data.items : [];
    const pagination = res.data.pagination;

    if (areaDetailName) areaDetailName.textContent = `${area.name} (${area.code})`;
    if (areaDetailLocationText) {
      areaDetailLocationText.textContent = `${area.warehouse_name} (${area.warehouse_code}) • Kode Area: ${area.code}`;
    }
    if (areaDetailDesc) areaDetailDesc.textContent = area.description || 'Tidak ada keterangan tambahan.';
    if (areaDetailStatus) {
      areaDetailStatus.textContent = area.is_active ? 'Aktif' : 'Nonaktif';
      areaDetailStatus.className = `status-pill ${
        area.is_active ? 'status-pill-active' : 'status-pill-inactive'
      }`;
    }
    if (areaDetailSkuCount) areaDetailSkuCount.textContent = formatNumber(stockSummary.sku_count || 0);
    if (areaDetailTotalStock) {
      areaDetailTotalStock.textContent = stockSummary.total_stock_display || '0';
    }

    if (items.length === 0) {
      areaDetailTableBody.innerHTML =
        '<tr><td colspan="8" class="table-state-cell">Belum ada stok barang yang tersimpan pada area/rak ini.</td></tr>';
      buildPagination(areaDetailPaginationInfo, areaDetailPaginationControls, pagination, (nextPage) => {
        state.areaDetailPage = nextPage;
        fetchAreaDetailItems().catch(() => {});
      });
      return;
    }

    const offset = ((pagination && pagination.page ? pagination.page : 1) - 1) * ITEMS_PER_PAGE;
    areaDetailTableBody.innerHTML = items
      .map((item, index) => {
        const qtyStr = formatQuantity(item.quantity, item.allow_decimal, item.decimal_precision);
        const itemStatusHtml = item.item_is_active
          ? '<span class="status-pill status-pill-active">Aktif</span>'
          : '<span class="status-pill status-pill-inactive">Diarsipkan</span>';

        return `
          <tr>
            <td class="col-no">${offset + index + 1}</td>
            <td class="col-kode">${escapeHtml(item.item_code)}</td>
            <td class="col-barcode">${item.barcode ? escapeHtml(item.barcode) : '-'}</td>
            <td class="col-nama">${escapeHtml(item.item_name)}</td>
            <td>${escapeHtml(item.category_name)}</td>
            <td>${escapeHtml(item.unit_name || item.unit_code)}</td>
            <td class="col-num">${escapeHtml(qtyStr)}</td>
            <td>${itemStatusHtml}</td>
          </tr>
        `;
      })
      .join('');

    buildPagination(areaDetailPaginationInfo, areaDetailPaginationControls, pagination, (nextPage) => {
      state.areaDetailPage = nextPage;
      fetchAreaDetailItems().catch(() => {});
    });
  }

  function openAreaDetailModal(areaId) {
    if (!areaDetailModalBackdrop) return;
    state.selectedAreaId = Number(areaId);
    state.areaDetailPage = 1;
    state.areaDetailSearch = '';
    state.areaDetailStatus = 'active';
    if (areaDetailSearchInput) areaDetailSearchInput.value = '';
    if (areaDetailStatusFilter) areaDetailStatusFilter.value = 'active';

    areaDetailModalBackdrop.style.display = 'flex';
    fetchAreaDetailItems().catch(() => {});
  }

  function closeAreaDetailModal() {
    if (areaDetailModalBackdrop) areaDetailModalBackdrop.style.display = 'none';
    state.selectedAreaId = null;
  }

  /* =========================================================================
     9. EVENT LISTENERS
     ========================================================================= */
  if (btnRetryGudang) {
    btnRetryGudang.addEventListener('click', () => {
      if (state.activeView === 'detail' && state.selectedWarehouseId) {
        openWarehouseDetail(state.selectedWarehouseId, state.activeTab, false);
      } else {
        loadListViewData();
      }
    });
  }

  if (warehouseSearchInput) {
    warehouseSearchInput.addEventListener(
      'input',
      debounce((e) => {
        state.whSearch = e.target.value.trim();
        state.whPage = 1;
        loadListViewData();
      })
    );
  }

  if (warehouseStatusFilter) {
    warehouseStatusFilter.addEventListener('change', (e) => {
      state.whStatus = e.target.value || 'all';
      state.whPage = 1;
      loadListViewData();
    });
  }

  if (btnTambahGudang) {
    btnTambahGudang.addEventListener('click', () => openWarehouseModal('add'));
  }

  if (warehouseTableBody) {
    warehouseTableBody.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const id = Number(btn.dataset.id);
      if (!id) return;

      if (action === 'detail-wh') {
        openWarehouseDetail(id, 'areas', true);
      } else if (action === 'edit-wh') {
        const wh = state.warehouses.find((item) => Number(item.id) === id);
        if (wh) openWarehouseModal('edit', wh);
      }
    });
  }

  if (btnBackToWarehouses) {
    btnBackToWarehouses.addEventListener('click', () => {
      switchView('list', null);
      updateUrlRoute(null, 'areas', false);
      loadListViewData();
    });
  }

  if (tabBtnAreas) {
    tabBtnAreas.addEventListener('click', () => setActiveDetailTab('areas', true));
  }

  if (tabBtnItems) {
    tabBtnItems.addEventListener('click', () => setActiveDetailTab('items', true));
  }

  if (areaSearchInput) {
    areaSearchInput.addEventListener(
      'input',
      debounce((e) => {
        state.areaSearch = e.target.value.trim();
        state.areaPage = 1;
        fetchWarehouseAreas().catch((err) => showErrorBanner(err.message));
      })
    );
  }

  if (areaStatusFilter) {
    areaStatusFilter.addEventListener('change', (e) => {
      state.areaStatus = e.target.value || 'all';
      state.areaPage = 1;
      fetchWarehouseAreas().catch((err) => showErrorBanner(err.message));
    });
  }

  if (btnTambahArea) {
    btnTambahArea.addEventListener('click', () => openAreaModal('add'));
  }

  if (areaTableBody) {
    areaTableBody.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const id = Number(btn.dataset.id);
      if (!id) return;

      if (action === 'detail-area') {
        openAreaDetailModal(id);
      } else if (action === 'edit-area') {
        const area = state.areas.find((a) => Number(a.id) === id);
        if (area) openAreaModal('edit', area);
      }
    });
  }

  if (whItemSearchInput) {
    whItemSearchInput.addEventListener(
      'input',
      debounce((e) => {
        state.whItemSearch = e.target.value.trim();
        state.whItemPage = 1;
        fetchWarehouseItems().catch((err) => showErrorBanner(err.message));
      })
    );
  }

  if (whItemAreaFilter) {
    whItemAreaFilter.addEventListener('change', (e) => {
      state.whItemAreaId = e.target.value || '';
      state.whItemPage = 1;
      fetchWarehouseItems().catch((err) => showErrorBanner(err.message));
    });
  }

  if (whItemStatusFilter) {
    whItemStatusFilter.addEventListener('change', (e) => {
      state.whItemStatus = e.target.value || 'active';
      state.whItemPage = 1;
      fetchWarehouseItems().catch((err) => showErrorBanner(err.message));
    });
  }

  // Modal Form Handlers
  if (warehouseForm) warehouseForm.addEventListener('submit', handleWarehouseSubmit);
  if (warehouseModalCloseBtn) warehouseModalCloseBtn.addEventListener('click', closeWarehouseModal);
  if (warehouseCancelBtn) warehouseCancelBtn.addEventListener('click', closeWarehouseModal);
  if (warehouseModalBackdrop) {
    warehouseModalBackdrop.addEventListener('click', (e) => {
      if (e.target === warehouseModalBackdrop) closeWarehouseModal();
    });
  }

  if (areaForm) areaForm.addEventListener('submit', handleAreaSubmit);
  if (areaModalCloseBtn) areaModalCloseBtn.addEventListener('click', closeAreaModal);
  if (areaCancelBtn) areaCancelBtn.addEventListener('click', closeAreaModal);
  if (areaModalBackdrop) {
    areaModalBackdrop.addEventListener('click', (e) => {
      if (e.target === areaModalBackdrop) closeAreaModal();
    });
  }

  if (areaDetailCloseBtn) areaDetailCloseBtn.addEventListener('click', closeAreaDetailModal);
  if (areaDetailCloseFooterBtn) areaDetailCloseFooterBtn.addEventListener('click', closeAreaDetailModal);
  if (areaDetailModalBackdrop) {
    areaDetailModalBackdrop.addEventListener('click', (e) => {
      if (e.target === areaDetailModalBackdrop) closeAreaDetailModal();
    });
  }

  if (areaDetailSearchInput) {
    areaDetailSearchInput.addEventListener(
      'input',
      debounce((e) => {
        state.areaDetailSearch = e.target.value.trim();
        state.areaDetailPage = 1;
        fetchAreaDetailItems().catch(() => {});
      })
    );
  }

  if (areaDetailStatusFilter) {
    areaDetailStatusFilter.addEventListener('change', (e) => {
      state.areaDetailStatus = e.target.value || 'active';
      state.areaDetailPage = 1;
      fetchAreaDetailItems().catch(() => {});
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (areaDetailModalBackdrop && areaDetailModalBackdrop.style.display === 'flex') {
      closeAreaDetailModal();
      return;
    }
    if (areaModalBackdrop && areaModalBackdrop.style.display === 'flex') {
      closeAreaModal();
      return;
    }
    if (warehouseModalBackdrop && warehouseModalBackdrop.style.display === 'flex') {
      closeWarehouseModal();
      return;
    }
    if (userDropdown) userDropdown.classList.remove('active');
    if (notificationDropdown) notificationDropdown.classList.remove('active');
  });

  window.addEventListener('popstate', () => {
    const { warehouseId, tab } = readUrlRoute();
    if (warehouseId) {
      openWarehouseDetail(warehouseId, tab, false);
    } else {
      switchView('list', null);
      loadListViewData();
    }
  });

  /* =========================================================================
     10. AUTHENTICATION BOOT
     ========================================================================= */
  async function initSessionAndBoot() {
    try {
      const res = await apiFetch(ENDPOINTS.auth.me);
      if (!res.ok || !res.data || !res.data.authenticated || !res.data.user) {
        window.location.replace('index.html');
        return;
      }

      state.currentUser = res.data.user;
      if (res.data.csrfToken) {
        setCsrfToken(res.data.csrfToken);
      }

      if (state.currentUser.must_change_password) {
        window.location.replace('change-password.html');
        return;
      }

      applyRolePermissions(state.currentUser);

      const displayName =
        state.currentUser.name || state.currentUser.full_name || state.currentUser.username || 'Pengguna';
      const displayRole = state.currentUser.role
        ? state.currentUser.role.charAt(0).toUpperCase() + state.currentUser.role.slice(1)
        : '';
      const displayEmail = state.currentUser.email || '';

      if (navUserName) navUserName.textContent = displayName;
      if (navUserRole) navUserRole.textContent = displayRole;
      if (dropdownUserFullname) dropdownUserFullname.textContent = displayName;
      if (dropdownUserEmail) dropdownUserEmail.textContent = displayEmail;

      await refreshAllWarehousesCatalog();

      const { warehouseId, tab } = readUrlRoute();
      if (warehouseId) {
        await openWarehouseDetail(warehouseId, tab, false);
      } else {
        switchView('list', null);
        await loadListViewData();
      }
    } catch (err) {
      showErrorBanner(err.message || 'Gagal memuat sesi atau menghubungi server.');
    }
  }

  initSessionAndBoot();

  if (window.OSTOCK_REALTIME) {
    const syncWarehouseView = () => {
      const { warehouseId } = readUrlRoute();
      if (warehouseId) {
        fetchWarehouseDetail(warehouseId);
        fetchWarehouseAreas();
        fetchWarehouseItems();
      } else {
        loadListViewData();
      }
    };
    window.OSTOCK_REALTIME.subscribe(
      ['warehouse:created', 'warehouse:updated', 'area:created', 'area:updated', 'inventory:updated', 'opname:approved'],
      syncWarehouseView,
      { debounceMs: 250 }
    );
    window.OSTOCK_REALTIME.onReconnect(syncWarehouseView);
  }
});
