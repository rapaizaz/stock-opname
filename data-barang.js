/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - DATA BARANG CONTROLLER (PHASE 02.5)
 * Real API Integration (MySQL via OSTOCK_API_CONFIG), Role-Aware UI,
 * Multi-Area Stock Modal, Archive/Restore (BR-04), Search, Filters & Pagination
 * =============================================================================
 */

document.addEventListener('DOMContentLoaded', () => {
  'use strict';

  const API_CONFIG = window.OSTOCK_API_CONFIG;
  if (!API_CONFIG || typeof API_CONFIG.apiFetch !== 'function') {
    console.error('OSTOCK_API_CONFIG unavailable. Pastikan api-config.js dimuat sebelum data-barang.js.');
    return;
  }

  const { apiFetch, ENDPOINTS, setCsrfToken, API_BASE_URL } = API_CONFIG;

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

  // Toolbar, Banner & Table Elements
  const barangSearchInput = document.getElementById('barangSearchInput');
  const filterKategoriBarang = document.getElementById('filterKategoriBarang');
  const filterStatusBarang = document.getElementById('filterStatusBarang');
  const btnScanBarcode = document.getElementById('btnScanBarcode');
  const btnTambahBarang = document.getElementById('btnTambahBarang');
  const dataBarangErrorBanner = document.getElementById('dataBarangErrorBanner');
  const dataBarangErrorText = document.getElementById('dataBarangErrorText');
  const btnRetryLoadBarang = document.getElementById('btnRetryLoadBarang');
  const tableBody = document.getElementById('barangTableBody');
  const paginationInfo = document.getElementById('paginationInfo');
  const paginationControls = document.getElementById('paginationControls');

  // Modal Form (Tambah / Edit) Elements
  const barangModalBackdrop = document.getElementById('barangModalBackdrop');
  const barangModalTitle = document.getElementById('barangModalTitle');
  const barangForm = document.getElementById('barangForm');
  const barangFormError = document.getElementById('barangFormError');
  const modalCloseBtn = document.getElementById('modalCloseBtn');
  const modalCancelBtn = document.getElementById('modalCancelBtn');
  const modalSubmitBtn = document.getElementById('modalSubmitBtn');
  const inputId = document.getElementById('inputId');
  const inputKode = document.getElementById('inputKode');
  const inputBarcode = document.getElementById('inputBarcode');
  const btnScanItemBarcode = document.getElementById('btnScanItemBarcode');
  const inputNama = document.getElementById('inputNama');
  const inputKategori = document.getElementById('inputKategori');
  const inputSatuan = document.getElementById('inputSatuan');
  const inputMinStock = document.getElementById('inputMinStock');
  const inputStok = document.getElementById('inputStok');
  const inputAreaLokasi = document.getElementById('inputAreaLokasi');
  const inputDeskripsi = document.getElementById('inputDeskripsi');
  const initialStockGroup = document.getElementById('initialStockGroup');
  const initialLocationGroup = document.getElementById('initialLocationGroup');

  // Location Multi-Area Modal Elements
  const locationModalBackdrop = document.getElementById('locationModalBackdrop');
  const locationModalTitle = document.getElementById('locationModalTitle');
  const locationModalCloseBtn = document.getElementById('locationModalCloseBtn');
  const locationCloseFooterBtn = document.getElementById('locationCloseFooterBtn');
  const locationItemSummary = document.getElementById('locationItemSummary');
  const locationModalError = document.getElementById('locationModalError');
  const locationTableBody = document.getElementById('locationTableBody');
  const locationAdjustForm = document.getElementById('locationAdjustForm');
  const locItemId = document.getElementById('locItemId');
  const locAreaSelect = document.getElementById('locAreaSelect');
  const locTargetQty = document.getElementById('locTargetQty');
  const locNotesInput = document.getElementById('locNotesInput');
  const locAdjustSubmitBtn = document.getElementById('locAdjustSubmitBtn');

  // Archive / Restore Confirmation Modal Elements
  const deleteModalBackdrop = document.getElementById('deleteModalBackdrop');
  const deleteModalTitle = document.getElementById('deleteModalTitle');
  const deleteModalCloseBtn = document.getElementById('deleteModalCloseBtn');
  const deleteCancelBtn = document.getElementById('deleteCancelBtn');
  const deleteConfirmBtn = document.getElementById('deleteConfirmBtn');
  const deleteModalMessage = document.getElementById('deleteModalMessage');

  // Excel Import Modal Elements (Phase 02.6)
  const btnImportExcel = document.getElementById('btnImportExcel');
  const importModalBackdrop = document.getElementById('importModalBackdrop');
  const importModalCloseBtn = document.getElementById('importModalCloseBtn');
  const importCancelBtn = document.getElementById('importCancelBtn');
  const btnDownloadTemplateExcel = document.getElementById('btnDownloadTemplateExcel');
  const importModalError = document.getElementById('importModalError');
  const importExcelFileInput = document.getElementById('importExcelFileInput');
  const importDuplicateMode = document.getElementById('importDuplicateMode');
  const importPreviewResult = document.getElementById('importPreviewResult');
  const importPreviewSummary = document.getElementById('importPreviewSummary');
  const importPreviewTableBody = document.getElementById('importPreviewTableBody');
  const btnPreviewImport = document.getElementById('btnPreviewImport');
  const btnCommitImport = document.getElementById('btnCommitImport');

  // Barcode Scanner Modal & Anchored Form Popover Elements
  const barcodeLookupBackdrop = document.getElementById('barcodeLookupBackdrop');
  const barcodeLookupCloseBtn = document.getElementById('barcodeLookupCloseBtn');
  const barcodeLookupScannerHost = document.getElementById('barcodeLookupScannerHost');
  const barcodeLookupResult = document.getElementById('barcodeLookupResult');
  const itemFormScannerPopover = document.getElementById('itemFormScannerPopover');

  const toastContainer = document.getElementById('toastContainer');

  /* =========================================================================
     1. APPLICATION STATE
     ========================================================================= */
  const ITEMS_PER_PAGE = 12;

  let currentUser = null;
  let isAdminUser = false;
  let currentPage = 1;
  let currentSearchQuery = '';
  let currentCategoryId = '';
  let currentStatusFilter = 'active';
  let isLoadingItems = false;

  let itemsList = [];
  let paginationMeta = { page: 1, limit: ITEMS_PER_PAGE, totalItems: 0, totalPages: 1 };
  let categoriesList = [];
  let unitsList = [];
  let allActiveAreas = [];

  let activeModalConfirmAction = null;
  let activeLocationVersions = new Map();
  let searchDebounceTimer = null;

  let lookupScanner = null;
  let formScanner = null;
  let isLookupModalOpen = false;
  let isFormScannerOpen = false;
  let lastLookupReturnFocusEl = null;
  let lastFormScannerReturnFocusEl = null;
  let lastLookupItem = null;
  let lastLookupScannedCode = '';
  let barcodeDuplicateCheckMsg = '';

  /* =========================================================================
     2. REFERENCE LOADERS (CATEGORIES, UNITS, WAREHOUSES/AREAS)
     ========================================================================= */
  function formatQuantity(value, allowDecimal = false, precision = 3) {
    const num = Number(value || 0);
    if (!Number.isFinite(num)) return '0';
    if (!allowDecimal || Number.isInteger(num)) {
      return num.toLocaleString('id-ID');
    }
    return num.toLocaleString('id-ID', {
      minimumFractionDigits: 0,
      maximumFractionDigits: Math.min(3, Math.max(0, Number(precision) || 3))
    });
  }

  async function loadReferenceMasterData() {
    const [catRes, unitRes, whRes] = await Promise.all([
      apiFetch(ENDPOINTS.master.categories),
      apiFetch(ENDPOINTS.master.units),
      apiFetch(`${ENDPOINTS.master.warehouses}?includeAreas=true&limit=100`)
    ]);

    if (catRes.ok && catRes.data && Array.isArray(catRes.data.categories)) {
      categoriesList = catRes.data.categories;
    }
    if (unitRes.ok && unitRes.data && Array.isArray(unitRes.data.units)) {
      unitsList = unitRes.data.units;
    }

    allActiveAreas = [];
    if (whRes.ok && whRes.data && Array.isArray(whRes.data.warehouses)) {
      whRes.data.warehouses.forEach((wh) => {
        if (!wh.is_active || !Array.isArray(wh.areas)) return;
        wh.areas.forEach((area) => {
          if (area.is_active) {
            allActiveAreas.push({
              id: area.id,
              warehouse_id: wh.id,
              warehouse_name: wh.name,
              name: area.name,
              code: area.code,
              display_location: area.display_location || `${wh.name} / ${area.name}`
            });
          }
        });
      });
    }

    populateCategoryDropdowns();
    populateUnitDropdown();
    populateAreaDropdowns();
  }

  function populateCategoryDropdowns() {
    if (filterKategoriBarang) {
      const prev = filterKategoriBarang.value;
      filterKategoriBarang.innerHTML = '<option value="">Semua Kategori</option>';
      categoriesList.forEach((cat) => {
        const opt = document.createElement('option');
        opt.value = String(cat.id);
        opt.textContent = cat.name;
        filterKategoriBarang.appendChild(opt);
      });
      if (prev) filterKategoriBarang.value = prev;
    }

    if (inputKategori) {
      inputKategori.innerHTML = '';
      categoriesList.forEach((cat) => {
        const opt = document.createElement('option');
        opt.value = String(cat.id);
        opt.textContent = cat.name;
        inputKategori.appendChild(opt);
      });
    }
  }

  function populateUnitDropdown() {
    if (!inputSatuan) return;
    inputSatuan.innerHTML = '';
    unitsList.forEach((u) => {
      const opt = document.createElement('option');
      opt.value = String(u.id);
      opt.textContent = u.allow_decimal ? `${u.name} (Desimal)` : u.name;
      inputSatuan.appendChild(opt);
    });
    syncQuantityStepFromSelectedUnit();
  }

  function populateAreaDropdowns() {
    const buildOptions = (selectEl, placeholder) => {
      if (!selectEl) return;
      selectEl.innerHTML = `<option value="">${placeholder}</option>`;
      allActiveAreas.forEach((area) => {
        const opt = document.createElement('option');
        opt.value = String(area.id);
        opt.textContent = `${area.display_location} (${area.code})`;
        selectEl.appendChild(opt);
      });
    };

    buildOptions(inputAreaLokasi, '-- Pilih Gudang / Area (wajib jika stok awal > 0) --');
    buildOptions(locAreaSelect, '-- Pilih Gudang / Area --');
  }

  function syncQuantityStepFromSelectedUnit() {
    if (!inputSatuan) return;
    const selectedUnit = unitsList.find((u) => String(u.id) === String(inputSatuan.value));
    const allowDecimal = Boolean(selectedUnit && selectedUnit.allow_decimal);
    if (inputStok) inputStok.step = allowDecimal ? 'any' : '1';
    if (inputMinStock) inputMinStock.step = allowDecimal ? 'any' : '1';
  }

  /* =========================================================================
     3. LIVE DATA BARANG API LOADING & TABLE RENDERING
     ========================================================================= */
  function hideErrorBanner() {
    if (dataBarangErrorBanner) {
      dataBarangErrorBanner.style.display = 'none';
    }
  }

  function showErrorBanner(message) {
    if (dataBarangErrorText) {
      dataBarangErrorText.textContent = message || 'Gagal memuat data barang dari server.';
    }
    if (dataBarangErrorBanner) {
      dataBarangErrorBanner.style.display = 'flex';
    }
  }

  async function fetchItems() {
    isLoadingItems = true;
    hideErrorBanner();
    renderLoadingState();

    const params = new URLSearchParams();
    params.set('page', String(currentPage));
    params.set('limit', String(ITEMS_PER_PAGE));
    if (currentSearchQuery) params.set('search', currentSearchQuery);
    if (currentCategoryId) params.set('category_id', currentCategoryId);
    if (isAdminUser && currentStatusFilter) params.set('status', currentStatusFilter);

    try {
      const res = await apiFetch(`${ENDPOINTS.items.base}?${params.toString()}`);

      if (res.status === 401) {
        window.location.replace('index.html');
        return;
      }

      if (!res.ok || !res.data || !res.data.success) {
        throw new Error((res.data && res.data.message) || `HTTP ${res.status}`);
      }

      itemsList = Array.isArray(res.data.items) ? res.data.items : [];
      paginationMeta = res.data.pagination || {
        page: currentPage,
        limit: ITEMS_PER_PAGE,
        totalItems: itemsList.length,
        totalPages: 1
      };
      currentPage = paginationMeta.page || 1;
      isLoadingItems = false;

      renderTable();
    } catch (err) {
      isLoadingItems = false;
      itemsList = [];
      showErrorBanner(err.message || 'Koneksi ke server terputus. Tidak ada data mock yang ditampilkan.');
      renderErrorTableState(err.message);
      if (paginationInfo) paginationInfo.textContent = 'Gagal memuat data barang';
      if (paginationControls) paginationControls.innerHTML = '';
    }
  }

  function renderLoadingState() {
    if (!tableBody) return;
    tableBody.innerHTML = `
      <tr>
        <td colspan="7" class="table-empty-row">
          <div class="table-empty-box">
            <p class="empty-title">Memuat data barang...</p>
            <p class="empty-desc">Mengambil data stok terbaru dari database.</p>
          </div>
        </td>
      </tr>
    `;
  }

  function renderErrorTableState(errorMsg) {
    if (!tableBody) return;
    tableBody.innerHTML = `
      <tr>
        <td colspan="7" class="table-empty-row">
          <div class="table-empty-box">
            <p class="empty-title">Gagal memuat data barang</p>
            <p class="empty-desc">${escapeHtml(errorMsg || 'Silakan klik Coba Lagi atau periksa backend server.')}</p>
          </div>
        </td>
      </tr>
    `;
  }

  function renderTable() {
    if (!tableBody) return;

    const totalItems = Number(paginationMeta.totalItems || 0);
    const totalPages = Math.max(1, Number(paginationMeta.totalPages || 1));
    const pageLimit = Number(paginationMeta.limit || ITEMS_PER_PAGE);
    const startIdx = (currentPage - 1) * pageLimit;

    if (itemsList.length === 0) {
      tableBody.innerHTML = `
        <tr>
          <td colspan="7" class="table-empty-row">
            <div class="table-empty-box">
              <p class="empty-title">Data barang tidak ditemukan</p>
              <p class="empty-desc">${
                currentSearchQuery || currentCategoryId || currentStatusFilter !== 'active'
                  ? 'Coba sesuaikan kata kunci pencarian atau filter kategori/status.'
                  : 'Belum ada barang terdaftar di database master barang.'
              }</p>
            </div>
          </td>
        </tr>
      `;
    } else {
      tableBody.innerHTML = itemsList
        .map((item, idx) => {
          const rowNum = startIdx + idx + 1;
          const formattedStock = formatQuantity(item.total_stock, item.allow_decimal, item.decimal_precision);
          const locationHint =
            item.locations_count > 1
              ? `${item.locations_count} lokasi area`
              : item.locations_summary
              ? item.locations_summary
              : 'Belum ditempatkan';

          const archivedBadge = !item.is_active
            ? '<span class="status-badge-archived">Diarsipkan</span>'
            : '';

          let actionHtml = `
            <button type="button" class="btn-action-lokasi" data-action="locations" data-id="${item.id}" title="Lihat rincian stok per gudang & area">Lokasi</button>
          `;

          if (isAdminUser) {
            if (item.is_active) {
              actionHtml += `
                <button type="button" class="btn-action-edit" data-action="edit" data-id="${item.id}">Edit</button>
                <button type="button" class="btn-action-delete" data-action="archive" data-id="${item.id}">Arsipkan</button>
              `;
            } else {
              actionHtml += `
                <button type="button" class="btn-action-restore" data-action="restore" data-id="${item.id}">Pulihkan</button>
              `;
            }
          }

          return `
            <tr>
              <td class="td-no">${rowNum}</td>
              <td class="td-kode">${escapeHtml(item.item_code)}</td>
              <td class="td-nama">${escapeHtml(item.name)}${archivedBadge}</td>
              <td class="td-kategori">${escapeHtml(item.category_name)}</td>
              <td class="td-satuan">${escapeHtml(item.unit_name)}</td>
              <td class="td-stok">
                <span>${escapeHtml(formattedStock)}</span>
                <span class="stock-locations-sub">${escapeHtml(locationHint)}</span>
              </td>
              <td class="td-aksi">
                <div class="action-buttons-group">${actionHtml}</div>
              </td>
            </tr>
          `;
        })
        .join('');
    }

    if (paginationInfo) {
      if (totalItems === 0) {
        paginationInfo.textContent = 'Menampilkan 0 dari 0 data';
      } else {
        const displayStart = startIdx + 1;
        const displayEnd = Math.min(startIdx + itemsList.length, totalItems);
        paginationInfo.textContent = `Menampilkan ${displayStart} - ${displayEnd} dari ${totalItems.toLocaleString('id-ID')} data`;
      }
    }

    renderPagination(totalPages);
  }

  function renderPagination(totalPages) {
    if (!paginationControls) return;
    if (isLoadingItems || (paginationMeta.totalItems || 0) === 0) {
      paginationControls.innerHTML = '';
      return;
    }

    const tokens = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) tokens.push(i);
    } else {
      tokens.push(1);
      if (currentPage > 3) tokens.push('...');
      const start = Math.max(2, currentPage - 1);
      const end = Math.min(totalPages - 1, currentPage + 1);
      for (let i = start; i <= end; i++) tokens.push(i);
      if (currentPage < totalPages - 2) tokens.push('...');
      tokens.push(totalPages);
    }

    let html = `
      <button type="button" class="page-btn" data-page="${currentPage - 1}" ${currentPage === 1 ? 'disabled' : ''} aria-label="Halaman Sebelumnya">&lt;</button>
    `;

    tokens.forEach((token) => {
      if (token === '...') {
        html += `<button type="button" class="page-btn page-ellipsis" disabled>...</button>`;
      } else {
        html += `<button type="button" class="page-btn ${token === currentPage ? 'active' : ''}" data-page="${token}">${token}</button>`;
      }
    });

    html += `
      <button type="button" class="page-btn" data-page="${currentPage + 1}" ${currentPage === totalPages ? 'disabled' : ''} aria-label="Halaman Berikutnya">&gt;</button>
    `;

    paginationControls.innerHTML = html;
  }

  /* =========================================================================
     4. SEARCH, FILTER & PAGINATION EVENTS
     ========================================================================= */
  if (barangSearchInput) {
    barangSearchInput.addEventListener('input', (e) => {
      const value = e.target.value.trim();
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(() => {
        currentSearchQuery = value;
        currentPage = 1;
        fetchItems();
      }, 280);
    });
  }

  if (filterKategoriBarang) {
    filterKategoriBarang.addEventListener('change', (e) => {
      currentCategoryId = e.target.value;
      currentPage = 1;
      fetchItems();
    });
  }

  if (filterStatusBarang) {
    filterStatusBarang.addEventListener('change', (e) => {
      currentStatusFilter = e.target.value || 'active';
      currentPage = 1;
      fetchItems();
    });
  }

  if (btnRetryLoadBarang) {
    btnRetryLoadBarang.addEventListener('click', () => {
      fetchItems();
    });
  }

  if (paginationControls) {
    paginationControls.addEventListener('click', (e) => {
      const btn = e.target.closest('.page-btn');
      if (!btn || btn.disabled || btn.classList.contains('page-ellipsis')) return;
      const targetPage = parseInt(btn.getAttribute('data-page'), 10);
      if (!Number.isNaN(targetPage) && targetPage >= 1 && targetPage <= (paginationMeta.totalPages || 1)) {
        currentPage = targetPage;
        fetchItems();
      }
    });
  }

  /* =========================================================================
     5. ADD / EDIT ITEM MODAL & MULTI-AREA LOCATION MODAL
     ========================================================================= */
  function showFormError(containerEl, message) {
    if (!containerEl) return;
    if (!message) {
      containerEl.style.display = 'none';
      containerEl.textContent = '';
    } else {
      containerEl.textContent = message;
      containerEl.style.display = 'block';
    }
  }

  function openAddModal(options = {}) {
    if (!isAdminUser) return;
    closeItemFormScanner({ restoreFocus: false });
    barcodeDuplicateCheckMsg = '';
    showFormError(barangFormError, '');
    if (barangModalTitle) barangModalTitle.textContent = 'Tambah Data Barang';
    if (inputId) inputId.value = '';
    if (inputKode) inputKode.value = '';
    if (inputBarcode) {
      inputBarcode.value =
        options && typeof options.barcode === 'string' ? options.barcode : '';
    }
    if (inputNama) inputNama.value = '';
    if (inputKategori && categoriesList.length > 0) inputKategori.value = String(categoriesList[0].id);
    if (inputSatuan && unitsList.length > 0) inputSatuan.value = String(unitsList[0].id);
    if (inputMinStock) inputMinStock.value = '0';
    if (inputStok) {
      inputStok.value = '0';
      inputStok.disabled = false;
    }
    if (inputAreaLokasi) inputAreaLokasi.value = '';
    if (inputDeskripsi) inputDeskripsi.value = '';
    if (initialStockGroup) initialStockGroup.style.display = 'flex';
    if (initialLocationGroup) initialLocationGroup.style.display = 'flex';

    syncQuantityStepFromSelectedUnit();

    if (barangModalBackdrop) {
      barangModalBackdrop.classList.add('active');
      if (inputKode) setTimeout(() => inputKode.focus(), 80);
    }
  }

  function openEditModal(item) {
    if (!isAdminUser || !item) return;
    closeItemFormScanner({ restoreFocus: false });
    barcodeDuplicateCheckMsg = '';
    showFormError(barangFormError, '');
    if (barangModalTitle) barangModalTitle.textContent = 'Edit Data Barang';
    if (inputId) inputId.value = String(item.id);
    if (inputKode) inputKode.value = item.item_code || '';
    if (inputBarcode) inputBarcode.value = item.barcode || '';
    if (inputNama) inputNama.value = item.name || '';
    if (inputKategori) inputKategori.value = String(item.category_id);
    if (inputSatuan) inputSatuan.value = String(item.unit_id);
    if (inputMinStock) inputMinStock.value = String(item.min_stock ?? 0);
    if (inputDeskripsi) inputDeskripsi.value = item.description || '';

    // Initial stock fields apply on creation; live stock is managed per location in the Lokasi modal
    if (inputStok) {
      inputStok.value = String(item.total_stock ?? 0);
      inputStok.disabled = true;
    }
    if (initialStockGroup) initialStockGroup.style.display = 'none';
    if (initialLocationGroup) initialLocationGroup.style.display = 'none';

    syncQuantityStepFromSelectedUnit();

    if (barangModalBackdrop) {
      barangModalBackdrop.classList.add('active');
      if (inputNama) setTimeout(() => inputNama.focus(), 80);
    }
  }

  function closeBarangModal() {
    closeItemFormScanner({ restoreFocus: false });
    if (barangModalBackdrop) {
      barangModalBackdrop.classList.remove('active');
    }
  }

  if (inputSatuan) {
    inputSatuan.addEventListener('change', syncQuantityStepFromSelectedUnit);
  }

  if (btnTambahBarang) btnTambahBarang.addEventListener('click', () => openAddModal());
  if (modalCloseBtn) modalCloseBtn.addEventListener('click', closeBarangModal);
  if (modalCancelBtn) modalCancelBtn.addEventListener('click', closeBarangModal);
  if (barangModalBackdrop) {
    barangModalBackdrop.addEventListener('click', (e) => {
      if (e.target === barangModalBackdrop) closeBarangModal();
    });
  }

  /* =========================================================================
     5B. BARCODE SCANNER INTEGRATION (TOOLBAR LOOKUP + FORM INLINE POPOVER)
     ========================================================================= */
  function buildBarcodeLookupUrl(cleanBarcode) {
    if (cleanBarcode.includes('/')) {
      return ENDPOINTS.items.byBarcodeQuery(cleanBarcode);
    }
    return ENDPOINTS.items.byBarcode(cleanBarcode);
  }

  async function checkBarcodeAvailability(rawBarcode, currentEditId = '') {
    const cleanBarcode = String(rawBarcode || '').trim();
    if (!cleanBarcode) {
      return { available: true, status: 'empty', barcode: '' };
    }

    try {
      const res = await apiFetch(buildBarcodeLookupUrl(cleanBarcode));
      if (res.status === 401) {
        window.location.replace('index.html');
        return { available: null, status: 'unauthorized' };
      }
      if (res.status === 404) {
        return { available: true, status: 'not_found', barcode: cleanBarcode };
      }
      if ((res.status === 200 || res.status === 409) && res.data && res.data.item) {
        const foundItem = res.data.item;
        if (currentEditId && Number(foundItem.id) === Number(currentEditId)) {
          return { available: true, status: 'self', barcode: cleanBarcode, item: foundItem };
        }
        const archivedTag = foundItem.is_active === false ? ' [Diarsipkan]' : '';
        return {
          available: false,
          status: res.status === 409 ? 'inactive' : 'found',
          barcode: cleanBarcode,
          item: foundItem,
          message: `Barcode "${cleanBarcode}" sudah digunakan oleh barang "${foundItem.name}" (${foundItem.item_code})${archivedTag}.`
        };
      }
      return {
        available: null,
        status: 'error',
        barcode: cleanBarcode,
        message: (res.data && res.data.message) || `Gagal memeriksa barcode (HTTP ${res.status}).`
      };
    } catch (err) {
      return {
        available: null,
        status: 'error',
        barcode: cleanBarcode,
        message: err.message || 'Terjadi kesalahan jaringan saat memeriksa barcode.'
      };
    }
  }

  async function validateFormBarcodeDuplicate({ blockOnError = false } = {}) {
    const rawBarcode = inputBarcode ? inputBarcode.value.trim() : '';
    const editId = inputId ? inputId.value.trim() : '';

    if (!rawBarcode) {
      if (barcodeDuplicateCheckMsg && barangFormError && barangFormError.textContent === barcodeDuplicateCheckMsg) {
        showFormError(barangFormError, '');
      }
      barcodeDuplicateCheckMsg = '';
      return true;
    }

    const result = await checkBarcodeAvailability(rawBarcode, editId);
    if (result.available === false) {
      barcodeDuplicateCheckMsg = result.message;
      showFormError(barangFormError, result.message);
      return false;
    }

    if (result.available === null && blockOnError) {
      barcodeDuplicateCheckMsg = result.message;
      showFormError(barangFormError, result.message);
      return false;
    }

    if (barcodeDuplicateCheckMsg && barangFormError && barangFormError.textContent === barcodeDuplicateCheckMsg) {
      showFormError(barangFormError, '');
    }
    barcodeDuplicateCheckMsg = '';
    return true;
  }

  function repositionItemFormScanner() {
    if (!isFormScannerOpen || !itemFormScannerPopover || !btnScanItemBarcode || !window.OStockBarcodeScanner) {
      return;
    }
    window.OStockBarcodeScanner.positionPopover(itemFormScannerPopover, btnScanItemBarcode);
  }

  async function closeItemFormScanner({ restoreFocus = true, restoreFocusTo = null } = {}) {
    isFormScannerOpen = false;
    window.removeEventListener('resize', repositionItemFormScanner);
    if (itemFormScannerPopover) {
      itemFormScannerPopover.classList.remove('active');
    }
    if (formScanner) {
      await formScanner.stop();
    }
    if (restoreFocus) {
      const target = restoreFocusTo || lastFormScannerReturnFocusEl || btnScanItemBarcode;
      if (target && typeof target.focus === 'function') {
        setTimeout(() => target.focus(), 20);
      }
    }
  }

  function openItemFormScanner() {
    if (!itemFormScannerPopover || !btnScanItemBarcode || !window.OStockBarcodeScanner) return;

    if (isFormScannerOpen) {
      closeItemFormScanner({ restoreFocus: true, restoreFocusTo: btnScanItemBarcode });
      return;
    }

    lastFormScannerReturnFocusEl = document.activeElement;

    if (!formScanner) {
      formScanner = new window.OStockBarcodeScanner({
        container: itemFormScannerPopover,
        embedded: false,
        showCloseButton: true,
        submitLabel: 'Gunakan',
        manualHint: 'Scan barcode dengan scanner USB (Enter) atau ketik kode lalu klik Gunakan.',
        onScan: async (scannedCode) => {
          if (inputBarcode) {
            inputBarcode.value = scannedCode;
          }
          await closeItemFormScanner({ restoreFocus: true, restoreFocusTo: inputBarcode });
          const isAvail = await validateFormBarcodeDuplicate();
          if (isAvail) {
            showToast(`Barcode "${scannedCode}" berhasil diisi.`, 'success');
          }
        },
        onClose: () => {
          closeItemFormScanner({ restoreFocus: true, restoreFocusTo: btnScanItemBarcode });
        }
      });
    }

    isFormScannerOpen = true;
    itemFormScannerPopover.classList.add('active');
    window.OStockBarcodeScanner.positionPopover(itemFormScannerPopover, btnScanItemBarcode);
    window.addEventListener('resize', repositionItemFormScanner);
    formScanner.open({ tab: 'camera' });
  }

  if (btnScanItemBarcode) {
    btnScanItemBarcode.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openItemFormScanner();
    });
  }

  if (inputBarcode) {
    inputBarcode.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        validateFormBarcodeDuplicate();
      }
    });
    inputBarcode.addEventListener('blur', () => {
      if (!isFormScannerOpen) {
        validateFormBarcodeDuplicate();
      }
    });
  }

  function renderBarcodeLookupCard(html) {
    if (!barcodeLookupResult) return;
    barcodeLookupResult.innerHTML = html;
    barcodeLookupResult.style.display = 'block';
  }

  async function handleToolbarBarcodeScan(rawScannedCode) {
    const cleanCode = String(rawScannedCode || '').trim();
    if (!cleanCode) return;
    lastLookupScannedCode = cleanCode;
    lastLookupItem = null;

    renderBarcodeLookupCard(`
      <div class="barcode-lookup-card">
        <div class="barcode-lookup-status">Memeriksa Barcode...</div>
        <div class="barcode-lookup-meta">Mencari kode <strong>${escapeHtml(cleanCode)}</strong> di database master barang.</div>
      </div>
    `);

    try {
      const res = await apiFetch(buildBarcodeLookupUrl(cleanCode));

      if (res.status === 401) {
        window.location.replace('index.html');
        return;
      }

      if (res.status === 200 && res.data && res.data.item) {
        const item = res.data.item;
        lastLookupItem = item;
        const formattedStock = formatQuantity(item.total_stock, item.allow_decimal, item.decimal_precision);
        const locs = Array.isArray(item.locations) ? item.locations : [];
        const locHtml =
          locs.length > 0
            ? locs
                .map(
                  (loc) =>
                    `${escapeHtml(loc.display_location)}: <strong>${escapeHtml(
                      formatQuantity(loc.quantity, item.allow_decimal, item.decimal_precision)
                    )} ${escapeHtml(item.unit_name)}</strong>`
                )
                .join(' &bull; ')
            : 'Belum ada stok tercatat di lokasi gudang';

        renderBarcodeLookupCard(`
          <div class="barcode-lookup-card barcode-lookup-card--found">
            <div class="barcode-lookup-status">Barang Ditemukan (Aktif)</div>
            <div class="barcode-lookup-title">${escapeHtml(item.name)}</div>
            <div class="barcode-lookup-meta">
              Kode: <strong>${escapeHtml(item.item_code)}</strong> &bull;
              Barcode: <strong>${escapeHtml(item.barcode || cleanCode)}</strong><br>
              Kategori: ${escapeHtml(item.category_name)} &bull;
              Total Stok: <strong>${escapeHtml(formattedStock)} ${escapeHtml(item.unit_name)}</strong>
            </div>
            <div class="barcode-lookup-locations">Rincian Lokasi: ${locHtml}</div>
            <div class="barcode-lookup-actions">
              <button type="button" class="btn-barcode-primary" data-lookup-action="filter-table">Filter ke Tabel</button>
              <button type="button" class="btn-barcode-secondary" data-lookup-action="locations">Lokasi Stok</button>
              ${
                isAdminUser
                  ? '<button type="button" class="btn-barcode-secondary" data-lookup-action="edit">Edit Barang</button>'
                  : ''
              }
              <button type="button" class="btn-barcode-secondary" data-lookup-action="rescan">Scan Lagi</button>
            </div>
          </div>
        `);
        return;
      }

      if (res.status === 409 && res.data && res.data.code === 'ITEM_INACTIVE' && res.data.item) {
        const item = res.data.item;
        lastLookupItem = item;
        renderBarcodeLookupCard(`
          <div class="barcode-lookup-card barcode-lookup-card--inactive">
            <div class="barcode-lookup-status">Barang Nonaktif / Diarsipkan</div>
            <div class="barcode-lookup-title">${escapeHtml(item.name)}</div>
            <div class="barcode-lookup-meta">
              Kode: <strong>${escapeHtml(item.item_code)}</strong> &bull;
              Barcode: <strong>${escapeHtml(item.barcode || cleanCode)}</strong><br>
              ${
                isAdminUser
                  ? 'Barang ini berstatus nonaktif (diarsipkan). Anda dapat meninjau atau memulihkannya dari daftar Arsip.'
                  : 'Barang dengan barcode ini sedang nonaktif / diarsipkan. Hubungi Admin untuk informasi lebih lanjut.'
              }
            </div>
            <div class="barcode-lookup-actions">
              ${
                isAdminUser
                  ? '<button type="button" class="btn-barcode-primary" data-lookup-action="view-archived">Lihat di Daftar Arsip</button>'
                  : ''
              }
              <button type="button" class="btn-barcode-secondary" data-lookup-action="rescan">Scan Lagi</button>
            </div>
          </div>
        `);
        return;
      }

      if (res.status === 404) {
        renderBarcodeLookupCard(`
          <div class="barcode-lookup-card barcode-lookup-card--not-found">
            <div class="barcode-lookup-status">Barcode Belum Terdaftar</div>
            <div class="barcode-lookup-meta">
              Kode barcode <strong>${escapeHtml(cleanCode)}</strong> belum terdaftar pada master data barang.
            </div>
            <div class="barcode-lookup-actions">
              ${
                isAdminUser
                  ? '<button type="button" class="btn-barcode-primary" data-lookup-action="add-prefill">+ Tambah Barang dengan Barcode Ini</button>'
                  : ''
              }
              <button type="button" class="btn-barcode-secondary" data-lookup-action="rescan">Scan Lagi</button>
            </div>
          </div>
        `);
        return;
      }

      renderBarcodeLookupCard(`
        <div class="barcode-lookup-card barcode-lookup-card--error">
          <div class="barcode-lookup-status">Gagal Memeriksa Barcode</div>
          <div class="barcode-lookup-meta">${escapeHtml((res.data && res.data.message) || `Terjadi kesalahan server (HTTP ${res.status}).`)}</div>
          <div class="barcode-lookup-actions">
            <button type="button" class="btn-barcode-primary" data-lookup-action="retry">Coba Lagi</button>
            <button type="button" class="btn-barcode-secondary" data-lookup-action="rescan">Scan Ulang</button>
          </div>
        </div>
      `);
    } catch (err) {
      renderBarcodeLookupCard(`
        <div class="barcode-lookup-card barcode-lookup-card--error">
          <div class="barcode-lookup-status">Kesalahan Jaringan</div>
          <div class="barcode-lookup-meta">${escapeHtml(err.message || 'Gagal menghubungi server.')}</div>
          <div class="barcode-lookup-actions">
            <button type="button" class="btn-barcode-primary" data-lookup-action="retry">Coba Lagi</button>
            <button type="button" class="btn-barcode-secondary" data-lookup-action="rescan">Scan Ulang</button>
          </div>
        </div>
      `);
    }
  }

  function openBarcodeLookupModal() {
    if (!barcodeLookupBackdrop || !barcodeLookupScannerHost || !window.OStockBarcodeScanner) return;
    lastLookupReturnFocusEl = document.activeElement;
    closeItemFormScanner({ restoreFocus: false });

    lastLookupItem = null;
    lastLookupScannedCode = '';
    if (barcodeLookupResult) {
      barcodeLookupResult.style.display = 'none';
      barcodeLookupResult.innerHTML = '';
    }

    if (!lookupScanner) {
      lookupScanner = new window.OStockBarcodeScanner({
        container: barcodeLookupScannerHost,
        embedded: true,
        showCloseButton: false,
        submitLabel: 'Cari',
        manualHint: 'Scan barcode menggunakan scanner USB/Bluetooth (Enter) atau ketik lalu klik Cari.',
        onScan: handleToolbarBarcodeScan
      });
    }

    isLookupModalOpen = true;
    barcodeLookupBackdrop.classList.add('active');
    lookupScanner.open({ tab: 'camera' });
    if (barcodeLookupCloseBtn) {
      setTimeout(() => barcodeLookupCloseBtn.focus(), 40);
    }
  }

  async function closeBarcodeLookupModal({ restoreFocus = true } = {}) {
    isLookupModalOpen = false;
    if (barcodeLookupBackdrop) {
      barcodeLookupBackdrop.classList.remove('active');
    }
    if (lookupScanner) {
      await lookupScanner.stop();
    }
    if (restoreFocus) {
      const target = lastLookupReturnFocusEl || btnScanBarcode;
      if (target && typeof target.focus === 'function') {
        setTimeout(() => target.focus(), 20);
      }
    }
  }

  if (btnScanBarcode) {
    btnScanBarcode.addEventListener('click', openBarcodeLookupModal);
  }
  if (barcodeLookupCloseBtn) {
    barcodeLookupCloseBtn.addEventListener('click', () => closeBarcodeLookupModal());
  }
  if (barcodeLookupBackdrop) {
    barcodeLookupBackdrop.addEventListener('click', (e) => {
      if (e.target === barcodeLookupBackdrop) closeBarcodeLookupModal();
    });
  }

  if (barcodeLookupResult) {
    barcodeLookupResult.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-lookup-action]');
      if (!btn) return;
      const action = btn.getAttribute('data-lookup-action');

      if (action === 'filter-table' && lastLookupItem) {
        const searchVal = lastLookupItem.barcode || lastLookupItem.item_code || lastLookupScannedCode;
        if (barangSearchInput) barangSearchInput.value = searchVal;
        currentSearchQuery = searchVal;
        currentPage = 1;
        await closeBarcodeLookupModal({ restoreFocus: false });
        await fetchItems();
      } else if (action === 'locations' && lastLookupItem) {
        const targetItem = lastLookupItem;
        await closeBarcodeLookupModal({ restoreFocus: false });
        openLocationModal(targetItem);
      } else if (action === 'edit' && lastLookupItem && isAdminUser) {
        const targetItem = lastLookupItem;
        await closeBarcodeLookupModal({ restoreFocus: false });
        openEditModal(targetItem);
      } else if (action === 'view-archived' && lastLookupItem && isAdminUser) {
        const targetCode = lastLookupItem.item_code || lastLookupScannedCode;
        currentStatusFilter = 'inactive';
        if (filterStatusBarang) filterStatusBarang.value = 'inactive';
        if (barangSearchInput) barangSearchInput.value = targetCode;
        currentSearchQuery = targetCode;
        currentPage = 1;
        await closeBarcodeLookupModal({ restoreFocus: false });
        await fetchItems();
      } else if (action === 'add-prefill' && isAdminUser) {
        const prefill = lastLookupScannedCode;
        await closeBarcodeLookupModal({ restoreFocus: false });
        openAddModal({ barcode: prefill });
      } else if (action === 'retry' && lastLookupScannedCode) {
        await handleToolbarBarcodeScan(lastLookupScannedCode);
      } else if (action === 'rescan' && lookupScanner) {
        if (barcodeLookupResult) {
          barcodeLookupResult.style.display = 'none';
          barcodeLookupResult.innerHTML = '';
        }
        await lookupScanner.open({ tab: lookupScanner.activeTab || 'camera' });
      }
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (isFormScannerOpen) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      closeItemFormScanner({ restoreFocus: true, restoreFocusTo: btnScanItemBarcode });
      return;
    }
    if (isLookupModalOpen) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      closeBarcodeLookupModal();
    }
  });

  if (barangForm) {
    barangForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!isAdminUser) return;
      closeItemFormScanner({ restoreFocus: false });
      showFormError(barangFormError, '');

      const barcodeValid = await validateFormBarcodeDuplicate({ blockOnError: true });
      if (!barcodeValid) {
        if (inputBarcode) inputBarcode.focus();
        return;
      }

      const editId = inputId ? inputId.value.trim() : '';
      const payload = {
        item_code: inputKode ? inputKode.value.trim() : '',
        barcode: inputBarcode && inputBarcode.value.trim() ? inputBarcode.value.trim() : null,
        name: inputNama ? inputNama.value.trim() : '',
        category_id: inputKategori ? Number(inputKategori.value) : null,
        unit_id: inputSatuan ? Number(inputSatuan.value) : null,
        min_stock: inputMinStock && inputMinStock.value !== '' ? Number(inputMinStock.value) : 0,
        description: inputDeskripsi && inputDeskripsi.value.trim() ? inputDeskripsi.value.trim() : null
      };

      if (!editId) {
        const initialQty = inputStok && inputStok.value !== '' ? Number(inputStok.value) : 0;
        if (initialQty > 0) {
          const areaVal = inputAreaLokasi ? Number(inputAreaLokasi.value) : 0;
          if (!areaVal) {
            showFormError(barangFormError, 'Pilih lokasi Gudang / Area apabila mencatat stok awal lebih dari 0.');
            return;
          }
          payload.warehouse_area_id = areaVal;
          payload.initial_stock = initialQty;
        }
      }

      if (modalSubmitBtn) modalSubmitBtn.disabled = true;
      try {
        const res = editId
          ? await apiFetch(ENDPOINTS.items.byId(editId), { method: 'PATCH', body: payload })
          : await apiFetch(ENDPOINTS.items.base, { method: 'POST', body: payload });

        if (!res.ok || !res.data || !res.data.success) {
          showFormError(barangFormError, (res.data && res.data.message) || 'Gagal menyimpan data barang.');
          return;
        }

        closeBarangModal();
        showToast(res.data.message || 'Data barang berhasil disimpan.', 'success');
        await fetchItems();
      } catch (err) {
        showFormError(barangFormError, err.message || 'Terjadi kesalahan jaringan saat menyimpan barang.');
      } finally {
        if (modalSubmitBtn) modalSubmitBtn.disabled = false;
      }
    });
  }

  /* =========================================================================
     MULTI-AREA LOCATION STOCK MODAL
     ========================================================================= */
  async function openLocationModal(item) {
    if (!item || !locationModalBackdrop) return;
    showFormError(locationModalError, '');
    activeLocationVersions = new Map();

    if (locationModalTitle) {
      locationModalTitle.textContent = `Lokasi Stok — ${item.item_code}`;
    }
    if (locationItemSummary) {
      locationItemSummary.innerHTML = `<strong>${escapeHtml(item.name)}</strong> (${escapeHtml(item.unit_name)}) &bull; Memuat lokasi...`;
    }
    if (locationTableBody) {
      locationTableBody.innerHTML = `<tr><td colspan="3" style="text-align:center;color:#64748B;">Memuat rincian lokasi...</td></tr>`;
    }
    if (locationAdjustForm) {
      locationAdjustForm.style.display = isAdminUser && item.is_active ? 'block' : 'none';
    }
    if (locItemId) locItemId.value = String(item.id);
    if (locAreaSelect) locAreaSelect.value = '';
    if (locTargetQty) {
      locTargetQty.value = '';
      locTargetQty.step = item.allow_decimal ? 'any' : '1';
    }
    if (locNotesInput) locNotesInput.value = '';

    locationModalBackdrop.classList.add('active');
    await refreshLocationModalData(item.id);
  }

  async function refreshLocationModalData(itemId) {
    try {
      const res = await apiFetch(ENDPOINTS.items.locations(itemId));
      if (!res.ok || !res.data || !res.data.success) {
        showFormError(locationModalError, (res.data && res.data.message) || 'Gagal memuat lokasi barang.');
        return;
      }

      const data = res.data;
      const meta = data.item || {};
      const locs = Array.isArray(data.locations) ? data.locations : [];
      activeLocationVersions = new Map();
      locs.forEach((loc) => {
        activeLocationVersions.set(String(loc.warehouse_area_id), loc.version);
      });

      const allowDecimal = Boolean(meta.allow_decimal);
      const precision = Number(meta.decimal_precision || 3);

      if (locationItemSummary) {
        locationItemSummary.innerHTML = `
          <strong>${escapeHtml(meta.name || '')}</strong> (${escapeHtml(meta.item_code || '')})
          &mdash; Total Stok Aktif: <strong>${escapeHtml(formatQuantity(data.total_stock, allowDecimal, precision))} ${escapeHtml(meta.unit_name || '')}</strong>
        `;
      }

      if (locationTableBody) {
        if (locs.length === 0) {
          locationTableBody.innerHTML = `
            <tr>
              <td colspan="3" style="text-align:center;color:#64748B;">Belum ada stok tercatat di area gudang mana pun.</td>
            </tr>
          `;
        } else {
          locationTableBody.innerHTML = locs
            .map(
              (loc) => `
              <tr>
                <td>${escapeHtml(loc.display_location)}</td>
                <td><strong>${escapeHtml(formatQuantity(loc.quantity, allowDecimal, precision))}</strong></td>
                <td>v${Number(loc.version || 0)}</td>
              </tr>
            `
            )
            .join('');
        }
      }
    } catch (err) {
      showFormError(locationModalError, err.message || 'Gagal menghubungi server.');
    }
  }

  function closeLocationModal() {
    if (locationModalBackdrop) {
      locationModalBackdrop.classList.remove('active');
    }
  }

  if (locationModalCloseBtn) locationModalCloseBtn.addEventListener('click', closeLocationModal);
  if (locationCloseFooterBtn) locationCloseFooterBtn.addEventListener('click', closeLocationModal);
  if (locationModalBackdrop) {
    locationModalBackdrop.addEventListener('click', (e) => {
      if (e.target === locationModalBackdrop) closeLocationModal();
    });
  }

  if (locationAdjustForm) {
    locationAdjustForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!isAdminUser) return;
      showFormError(locationModalError, '');

      const id = locItemId ? locItemId.value : '';
      const areaId = locAreaSelect ? Number(locAreaSelect.value) : 0;
      const qtyVal = locTargetQty ? locTargetQty.value : '';
      const notesVal = locNotesInput ? locNotesInput.value.trim() : '';

      if (!id || !areaId || qtyVal === '') {
        showFormError(locationModalError, 'Pilih area lokasi dan isi kuantitas stok target.');
        return;
      }

      const body = {
        warehouse_area_id: areaId,
        quantity: Number(qtyVal),
        notes: notesVal || 'Pembaruan stok lokasi dari Data Barang'
      };
      if (activeLocationVersions.has(String(areaId))) {
        body.expected_version = activeLocationVersions.get(String(areaId));
      }

      if (locAdjustSubmitBtn) locAdjustSubmitBtn.disabled = true;
      try {
        const res = await apiFetch(ENDPOINTS.items.locations(id), {
          method: 'POST',
          body
        });

        if (!res.ok || !res.data || !res.data.success) {
          showFormError(locationModalError, (res.data && res.data.message) || 'Gagal memperbarui stok lokasi.');
          if (res.status === 409) {
            await refreshLocationModalData(id);
          }
          return;
        }

        showToast(res.data.message || 'Stok lokasi berhasil diperbarui.', 'success');
        if (locTargetQty) locTargetQty.value = '';
        if (locNotesInput) locNotesInput.value = '';
        await Promise.all([refreshLocationModalData(id), fetchItems()]);
      } catch (err) {
        showFormError(locationModalError, err.message || 'Terjadi kesalahan jaringan.');
      } finally {
        if (locAdjustSubmitBtn) locAdjustSubmitBtn.disabled = false;
      }
    });
  }

  /* =========================================================================
     ARCHIVE (BR-04 SOFT DELETE) & RESTORE CONFIRMATION MODAL
     ========================================================================= */
  function openDeleteModal(item) {
    if (!isAdminUser || !item || !deleteModalBackdrop) return;
    if (deleteModalTitle) deleteModalTitle.textContent = 'Konfirmasi Arsipkan Barang';
    if (deleteModalMessage) {
      deleteModalMessage.textContent = `Apakah Anda yakin ingin mengarsipkan barang "${item.name}" (${item.item_code})? Data histori opname dan transaksi tetap tersimpan dan dapat dipulihkan.`;
    }
    if (deleteConfirmBtn) {
      deleteConfirmBtn.textContent = 'Arsipkan';
      deleteConfirmBtn.style.backgroundColor = '';
    }

    activeModalConfirmAction = async () => {
      const res = await apiFetch(ENDPOINTS.items.byId(item.id), { method: 'DELETE' });
      if (!res.ok || !res.data || !res.data.success) {
        showToast((res.data && res.data.message) || 'Gagal mengarsipkan barang.', 'error');
        return false;
      }
      showToast(res.data.message || 'Barang berhasil diarsipkan.', 'success');
      return true;
    };

    deleteModalBackdrop.classList.add('active');
  }

  function openRestoreModal(item) {
    if (!isAdminUser || !item || !deleteModalBackdrop) return;
    if (deleteModalTitle) deleteModalTitle.textContent = 'Pulihkan Barang Diarsipkan';
    if (deleteModalMessage) {
      deleteModalMessage.textContent = `Pulihkan barang "${item.name}" (${item.item_code}) kembali ke katalog aktif?`;
    }
    if (deleteConfirmBtn) {
      deleteConfirmBtn.textContent = 'Pulihkan';
      deleteConfirmBtn.style.backgroundColor = '#059669';
    }

    activeModalConfirmAction = async () => {
      const res = await apiFetch(ENDPOINTS.items.restore(item.id), { method: 'PATCH', body: {} });
      if (!res.ok || !res.data || !res.data.success) {
        showToast((res.data && res.data.message) || 'Gagal memulihkan barang.', 'error');
        return false;
      }
      showToast(res.data.message || 'Barang berhasil dipulihkan.', 'success');
      return true;
    };

    deleteModalBackdrop.classList.add('active');
  }

  function closeDeleteModal() {
    if (deleteModalBackdrop) {
      deleteModalBackdrop.classList.remove('active');
    }
    activeModalConfirmAction = null;
  }

  if (deleteModalCloseBtn) deleteModalCloseBtn.addEventListener('click', closeDeleteModal);
  if (deleteCancelBtn) deleteCancelBtn.addEventListener('click', closeDeleteModal);
  if (deleteModalBackdrop) {
    deleteModalBackdrop.addEventListener('click', (e) => {
      if (e.target === deleteModalBackdrop) closeDeleteModal();
    });
  }

  if (deleteConfirmBtn) {
    deleteConfirmBtn.addEventListener('click', async () => {
      if (typeof activeModalConfirmAction !== 'function') return;
      deleteConfirmBtn.disabled = true;
      try {
        const succeeded = await activeModalConfirmAction();
        closeDeleteModal();
        if (succeeded) {
          await fetchItems();
        }
      } finally {
        deleteConfirmBtn.disabled = false;
      }
    });
  }

  if (tableBody) {
    tableBody.addEventListener('click', (e) => {
      const actionBtn = e.target.closest('button[data-action]');
      if (!actionBtn) return;
      const action = actionBtn.getAttribute('data-action');
      const id = Number(actionBtn.getAttribute('data-id'));
      const item = itemsList.find((row) => Number(row.id) === id);
      if (!item) return;

      if (action === 'locations') openLocationModal(item);
      else if (action === 'edit') openEditModal(item);
      else if (action === 'archive') openDeleteModal(item);
      else if (action === 'restore') openRestoreModal(item);
    });
  }

  /* =========================================================================
     6. TOAST NOTIFICATIONS
     ========================================================================= */
  function showToast(message, type = 'success') {
    if (!toastContainer) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type === 'error' ? 'toast-error' : 'toast-success'}`;
    toast.innerHTML = `<span>${escapeHtml(message)}</span>`;
    toastContainer.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add('show'));

    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 300);
    }, 3500);
  }

  /* =========================================================================
     7. FIXED PUSH SIDEBAR LOGIC (Delegated to Unified window.OSTOCK_SIDEBAR)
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

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (isFormScannerOpen || isLookupModalOpen) return;
      if (importModalBackdrop && importModalBackdrop.classList.contains('active')) {
        closeImportModal();
      } else if (locationModalBackdrop && locationModalBackdrop.classList.contains('active')) {
        closeLocationModal();
      } else if (barangModalBackdrop && barangModalBackdrop.classList.contains('active')) {
        closeBarangModal();
      } else if (deleteModalBackdrop && deleteModalBackdrop.classList.contains('active')) {
        closeDeleteModal();
      } else if (appLayout && appLayout.classList.contains('sidebar-open') && window.innerWidth <= 768) {
        toggleSidebar(false);
      }
      if (userDropdown) userDropdown.classList.remove('active');
      if (notificationDropdown) notificationDropdown.classList.remove('active');
    }
  });

  /* =========================================================================
     EXCEL IMPORT MODAL (PHASE 02.6)
     ========================================================================= */
  let lastValidatedImportBuffer = null;

  function openImportModal() {
    if (!isAdminUser || !importModalBackdrop) return;
    lastValidatedImportBuffer = null;
    showFormError(importModalError, '');
    if (importExcelFileInput) importExcelFileInput.value = '';
    if (importDuplicateMode) importDuplicateMode.value = 'skip';
    if (importPreviewResult) importPreviewResult.style.display = 'none';
    if (importPreviewTableBody) importPreviewTableBody.innerHTML = '';
    if (btnCommitImport) btnCommitImport.disabled = true;
    importModalBackdrop.classList.add('active');
  }

  function closeImportModal() {
    if (importModalBackdrop) {
      importModalBackdrop.classList.remove('active');
    }
  }

  if (btnImportExcel) btnImportExcel.addEventListener('click', openImportModal);
  if (importModalCloseBtn) importModalCloseBtn.addEventListener('click', closeImportModal);
  if (importCancelBtn) importCancelBtn.addEventListener('click', closeImportModal);
  if (importModalBackdrop) {
    importModalBackdrop.addEventListener('click', (e) => {
      if (e.target === importModalBackdrop) closeImportModal();
    });
  }

  if (btnDownloadTemplateExcel) {
    btnDownloadTemplateExcel.addEventListener('click', () => {
      window.open(`${API_BASE_URL}${ENDPOINTS.items.importTemplate}`, '_blank', 'noopener');
    });
  }

  if (importExcelFileInput) {
    importExcelFileInput.addEventListener('change', () => {
      lastValidatedImportBuffer = null;
      if (btnCommitImport) btnCommitImport.disabled = true;
      if (importPreviewResult) importPreviewResult.style.display = 'none';
      showFormError(importModalError, '');
    });
  }

  if (btnPreviewImport) {
    btnPreviewImport.addEventListener('click', async () => {
      if (!isAdminUser) return;
      showFormError(importModalError, '');

      const file = importExcelFileInput && importExcelFileInput.files && importExcelFileInput.files[0];
      if (!file) {
        showFormError(importModalError, 'Pilih file Excel (.xlsx) terlebih dahulu.');
        return;
      }

      btnPreviewImport.disabled = true;
      if (btnCommitImport) btnCommitImport.disabled = true;

      try {
        const buffer = await file.arrayBuffer();
        const mode = importDuplicateMode ? importDuplicateMode.value : 'skip';
        const res = await apiFetch(`${ENDPOINTS.items.importPreview}?mode=${encodeURIComponent(mode)}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          },
          body: buffer
        });

        if (!res.ok || !res.data || !res.data.success) {
          showFormError(importModalError, (res.data && res.data.message) || 'Gagal memproses preview file Excel.');
          return;
        }

        const summary = res.data.summary || {};
        const rows = Array.isArray(res.data.rows) ? res.data.rows : [];
        if (importPreviewSummary) {
          importPreviewSummary.innerHTML = `
            Total: <strong>${summary.totalRows || 0}</strong> baris &bull;
            Tambah: <strong>${summary.willInsertCount || 0}</strong> &bull;
            Perbarui: <strong>${summary.willUpdateCount || 0}</strong> &bull;
            Lewati: <strong>${summary.willSkipCount || 0}</strong> &bull;
            Error: <strong style="color:${summary.errorCount > 0 ? '#DC2626' : '#059669'};">${summary.errorCount || 0}</strong>
          `;
        }

        if (importPreviewTableBody) {
          importPreviewTableBody.innerHTML = rows
            .slice(0, 100)
            .map((r) => {
              const info =
                r.errors && r.errors.length > 0
                  ? r.errors.join(' ')
                  : r.normalized && r.normalized.display_location
                  ? `Lokasi: ${r.normalized.display_location} (${r.normalized.stok_awal ?? 0})`
                  : 'Siap diproses';
              return `
                <tr>
                  <td>${r.rowNumber}</td>
                  <td>${escapeHtml(r.raw.kode_barang)}</td>
                  <td>${escapeHtml(r.raw.nama_barang)}</td>
                  <td><strong>${escapeHtml(r.status.toUpperCase())}</strong> (${escapeHtml(r.action)})</td>
                  <td style="color:${r.status === 'error' ? '#DC2626' : '#475569'};">${escapeHtml(info)}</td>
                </tr>
              `;
            })
            .join('');
        }

        if (importPreviewResult) importPreviewResult.style.display = 'block';
        lastValidatedImportBuffer = summary.errorCount === 0 ? buffer : null;
        if (btnCommitImport) {
          btnCommitImport.disabled = summary.errorCount > 0 || (summary.willInsertCount + summary.willUpdateCount === 0);
        }
      } catch (err) {
        showFormError(importModalError, err.message || 'Terjadi kesalahan saat membaca file Excel.');
      } finally {
        btnPreviewImport.disabled = false;
      }
    });
  }

  if (btnCommitImport) {
    btnCommitImport.addEventListener('click', async () => {
      if (!isAdminUser || !lastValidatedImportBuffer) return;
      showFormError(importModalError, '');
      btnCommitImport.disabled = true;

      try {
        const mode = importDuplicateMode ? importDuplicateMode.value : 'skip';
        const res = await apiFetch(`${ENDPOINTS.items.importCommit}?mode=${encodeURIComponent(mode)}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          },
          body: lastValidatedImportBuffer
        });

        if (!res.ok || !res.data || !res.data.success) {
          showFormError(importModalError, (res.data && res.data.message) || 'Import gagal dijalankan.');
          return;
        }

        closeImportModal();
        showToast(res.data.message || 'Import Data Barang selesai.', 'success');
        await fetchItems();
      } catch (err) {
        showFormError(importModalError, err.message || 'Terjadi kesalahan jaringan saat commit import.');
      } finally {
        btnCommitImport.disabled = false;
      }
    });
  }

  /* =========================================================================
     8. NAVBAR DROPDOWNS & LOGOUT
     ========================================================================= */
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
        await closeItemFormScanner({ restoreFocus: false });
        await closeBarcodeLookupModal({ restoreFocus: false });
        await apiFetch(ENDPOINTS.auth.logout, { method: 'POST', body: {} });
      } catch (_err) {
        // Proceed with redirect even if logout request encounters network error
      }
      window.location.href = 'index.html';
    });
  }

  /* =========================================================================
     9. AUTHENTICATION BOOT & ROLE-AWARE INITIALIZATION
     ========================================================================= */
  function applyRolePermissions(user) {
    isAdminUser = String((user && user.role) || '').trim().toLowerCase() === 'admin';

    const navManageUserItem = document.getElementById('navManageUserItem');
    if (navManageUserItem) {
      navManageUserItem.style.display = isAdminUser ? 'block' : 'none';
    }

    if (btnTambahBarang) {
      btnTambahBarang.style.display = isAdminUser ? 'inline-flex' : 'none';
    }

    if (btnImportExcel) {
      btnImportExcel.style.display = isAdminUser ? 'inline-flex' : 'none';
    }

    if (filterStatusBarang) {
      filterStatusBarang.style.display = isAdminUser ? 'inline-block' : 'none';
    }
  }

  async function initSessionAndBoot() {
    try {
      const res = await apiFetch(ENDPOINTS.auth.me);
      if (!res.ok || !res.data || !res.data.authenticated || !res.data.user) {
        window.location.replace('index.html');
        return;
      }

      currentUser = res.data.user;
      if (res.data.csrfToken) {
        setCsrfToken(res.data.csrfToken);
      }

      if (currentUser.must_change_password) {
        window.location.replace('change-password.html');
        return;
      }

      applyRolePermissions(currentUser);

      const displayName = currentUser.name || currentUser.full_name || currentUser.username || 'Pengguna';
      const displayRole = currentUser.role
        ? currentUser.role.charAt(0).toUpperCase() + currentUser.role.slice(1)
        : '';
      const displayEmail = currentUser.email || '';

      if (navUserName) navUserName.textContent = displayName;
      if (navUserRole) navUserRole.textContent = displayRole;
      if (dropdownUserFullname) dropdownUserFullname.textContent = displayName;
      if (dropdownUserEmail) dropdownUserEmail.textContent = displayEmail;

      await loadReferenceMasterData();
      await fetchItems();
    } catch (err) {
      showErrorBanner(err.message || 'Gagal memuat sesi atau menghubungi server.');
      renderErrorTableState(err.message);
    }
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  initSessionAndBoot();

  if (window.OSTOCK_REALTIME) {
    window.OSTOCK_REALTIME.subscribe(
      ['item:created', 'item:updated', 'item:archived', 'item:restored', 'inventory:updated', 'opname:approved'],
      () => fetchItems(),
      { debounceMs: 250 }
    );
    window.OSTOCK_REALTIME.onReconnect(() => fetchItems());
  }
});
