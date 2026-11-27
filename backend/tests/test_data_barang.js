/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - DATA BARANG VERIFICATION SUITE
 * Tests HTML structure, CSS fidelity, Toolbar, 7-col Table, Pagination, CRUD & Modals
 * =============================================================================
 */

const fs = require('fs');
const path = require('path');

const rootDir = path.join(__dirname, '..', '..');
const htmlPath = path.join(rootDir, 'data-barang.html');
const cssPath = path.join(rootDir, 'data-barang.css');
const jsPath = path.join(rootDir, 'data-barang.js');
const dashboardHtmlPath = path.join(rootDir, 'dashboard.html');
const laporanHtmlPath = path.join(rootDir, 'laporan.html');
const detailOpnameHtmlPath = path.join(rootDir, 'detail-opname.html');

console.log('=============================================================================');
console.log('PT ADITYA CREATIVES MANUFACTURING - DATA BARANG TEST SUITE');
console.log('=============================================================================\n');

if (!fs.existsSync(htmlPath)) {
  console.error('[FAIL] data-barang.html does not exist');
  process.exit(1);
}
if (!fs.existsSync(cssPath)) {
  console.error('[FAIL] data-barang.css does not exist');
  process.exit(1);
}
if (!fs.existsSync(jsPath)) {
  console.error('[FAIL] data-barang.js does not exist');
  process.exit(1);
}

const html = fs.readFileSync(htmlPath, 'utf-8');
const css = fs.readFileSync(cssPath, 'utf-8');
const js = fs.readFileSync(jsPath, 'utf-8');
const dashboardHtml = fs.readFileSync(dashboardHtmlPath, 'utf-8');
const laporanHtml = fs.readFileSync(laporanHtmlPath, 'utf-8');
const detailOpnameHtml = fs.readFileSync(detailOpnameHtmlPath, 'utf-8');

const checks = [
  // 1. Layout & Shared Architecture
  ['Layout: Unified #appLayout present', html.includes('id="appLayout"')],
  ['Layout: Fixed Sidebar present', html.includes('id="sidebarDrawer"')],
  ['Layout: Data Barang active in sidebar', html.includes('class="nav-item active"') && html.includes('data-barang.html')],
  ['Layout: Dashboard link in sidebar', html.includes('href="dashboard.html"')],
  ['Layout: Stock Opname link in sidebar', (html.includes('href="stock-opname.html"') || html.includes('href="detail-opname.html"'))],
  ['Layout: Laporan link in sidebar', html.includes('href="laporan.html"')],
  ['Layout: Close button in sidebar', html.includes('id="sidebarCloseBtn"')],
  ['Layout: Mobile overlay container present', html.includes('id="sidebarOverlay"')],

  // 2. Navbar
  ['Navbar: Hamburger button present', html.includes('id="hamburgerBtn"')],
  ['Navbar: Notification bell present', html.includes('id="notificationBtn"')],
  ['Navbar: User profile Haffiz Putra / Admin', html.includes('Haffiz Putra') && html.includes('Admin')],

  // 3. Page Header
  ['Header: Title "Data Barang"', html.includes('class="data-barang-title"') && html.includes('Data Barang')],
  ['Header: Description "Kelola data barang yang tersedia di gudang."', html.includes('Kelola data barang yang tersedia di gudang.')],

  // 4. Search & Action Toolbar
  ['Toolbar: Search input present', html.includes('id="barangSearchInput"')],
  ['Toolbar: Search input placeholder matches Figma', html.includes('Cari nama / kode barang...')],
  ['Toolbar: Search magnifying glass icon present', html.includes('search-input-icon')],
  ['Toolbar: Button "+ Tambah Barang" present', html.includes('id="btnTambahBarang"') && html.includes('Tambah Barang')],

  // 5. 7-Column Table Headers
  ['Table Header: No', html.includes('th-no') && html.includes('>No<')],
  ['Table Header: Kode Barang', html.includes('th-kode') && html.includes('>Kode Barang<')],
  ['Table Header: Nama Barang', html.includes('th-nama') && html.includes('>Nama Barang<')],
  ['Table Header: Kategori', html.includes('th-kategori') && html.includes('>Kategori<')],
  ['Table Header: Satuan', html.includes('th-satuan') && html.includes('>Satuan<')],
  ['Table Header: Stok Sistem', html.includes('th-stok') && html.includes('>Stok Sistem<')],
  ['Table Header: Aksi', html.includes('th-aksi') && html.includes('>Aksi<')],

  // 6. Pagination Elements & Phase 02 Controls
  ['Pagination: Container present', html.includes('class="pagination-container"')],
  ['Pagination: Info label container present', html.includes('id="paginationInfo"')],
  ['Pagination: Controls container present', html.includes('id="paginationControls"')],
  ['Toolbar: Category filter select present', html.includes('id="filterKategoriBarang"')],
  ['Toolbar: Admin status filter select present', html.includes('id="filterStatusBarang"')],
  ['Error Banner: Explicit API error banner present', html.includes('id="dataBarangErrorBanner"') && html.includes('id="btnRetryLoadBarang"')],

  // 7. Modals & Forms
  ['Modal: Form modal backdrop and dialog present', html.includes('id="barangModalBackdrop"') && html.includes('class="modal-dialog"')],
  ['Modal: Form inputs (Kode, Barcode, Nama, Kategori, Satuan, MinStock, Stok, Area)', html.includes('id="inputKode"') && html.includes('id="inputBarcode"') && html.includes('id="inputNama"') && html.includes('id="inputKategori"') && html.includes('id="inputSatuan"') && html.includes('id="inputMinStock"') && html.includes('id="inputStok"') && html.includes('id="inputAreaLokasi"')],
  ['Modal: Multi-area location modal present', html.includes('id="locationModalBackdrop"') && html.includes('id="locationAdjustForm"')],
  ['Modal: Form buttons (Batal, Simpan)', html.includes('id="modalCancelBtn"') && html.includes('id="modalSubmitBtn"')],
  ['Modal: Soft-delete / Archive confirmation modal present', html.includes('id="deleteModalBackdrop"') && html.includes('id="deleteConfirmBtn"')],
  ['Script: api-config.js loaded before data-barang.js', html.indexOf('src="api-config.js"') > 0 && html.indexOf('src="api-config.js"') < html.indexOf('src="data-barang.js"')],
  ['Toast: Feedback container present', html.includes('id="toastContainer"')],

  // 8. CSS Fidelity & Styling Rules
  ['CSS: Toolbar flex alignment', css.includes('.data-barang-toolbar') && css.includes('display: flex')],
  ['CSS: Search input filling available space', css.includes('.search-input-wrapper') && css.includes('flex: 1')],
  ['CSS: Blue + Tambah Barang button', css.includes('.btn-tambah-barang') && css.includes('var(--primary-blue)')],
  ['CSS: Table container .data-barang-card', css.includes('.data-barang-card') && css.includes('border-radius')],
  ['CSS: Table header navy bold styling', css.includes('.data-barang-table thead th') && css.includes('font-weight: 700')],
  ['CSS: Solid Blue Edit button #0066FF', css.includes('.btn-action-edit') && css.includes('var(--primary-blue)')],
  ['CSS: Solid Red Delete/Archive button #EF4444', css.includes('.btn-action-delete') && css.includes('var(--accent-red)')],
  ['CSS: Pagination button styling', css.includes('.page-btn') && css.includes('.page-btn.active')],
  ['CSS: Responsive media queries for mobile', css.includes('@media (max-width: 768px)')],

  // 9. JavaScript Logic, Real API Wiring & Security Contracts (Zero Mock Data)
  ['JS: Uses OSTOCK_API_CONFIG apiFetch (no hardcoded mock dataset)', js.includes('OSTOCK_API_CONFIG') && !js.includes('basePageOneItems') && !js.includes('catalogSamples') && !js.includes('let allBarang')],
  ['JS: Fetches live categories, units, warehouses and items APIs', js.includes('ENDPOINTS.master.categories') && js.includes('ENDPOINTS.master.units') && js.includes('ENDPOINTS.master.warehouses') && js.includes('ENDPOINTS.items.base')],
  ['JS: Supports multi-area locations & archive restore endpoints', js.includes('ENDPOINTS.items.locations') && js.includes('ENDPOINTS.items.restore')],
  ['JS: Explicit API error banner handling without mock fallback', js.includes('showErrorBanner') && js.includes('renderErrorTableState')],
  ['JS: Role-aware action visibility (Admin CRUD vs Operator/Pimpinan read-only)', js.includes('applyRolePermissions') && js.includes('isAdminUser')],
  ['JS: 12 items per page pagination logic', js.includes('ITEMS_PER_PAGE = 12')],
  ['JS: Debounced server-side search query filtering', js.includes('barangSearchInput') && js.includes('currentSearchQuery')],
  ['JS: Table rendering with Lokasi, Edit, Arsipkan & Pulihkan actions', js.includes('renderTable') && js.includes('btn-action-lokasi') && js.includes('btn-action-edit') && js.includes('btn-action-delete') && js.includes('btn-action-restore')],
  ['JS: Add/Edit item modal handlers', js.includes('btnTambahBarang') && js.includes('openAddModal') && js.includes('openEditModal') && js.includes('inputId')],
  ['JS: Archive/Restore confirmation modal handlers', js.includes('openDeleteModal') && js.includes('openRestoreModal') && js.includes('deleteConfirmBtn')],
  ['JS: Toast feedback notifications', js.includes('showToast') && (js.includes('toastContainer') || js.includes('toast-container'))],
  ['JS: Push sidebar toggle synchronization', js.includes('toggleSidebar') && js.includes('sidebar-open')],
  ['JS: Enforces session auth & must_change_password redirect cleanly', js.includes('ENDPOINTS.auth.me') && js.includes('must_change_password') && js.includes('change-password.html') && js.includes('navManageUserItem')],
  ['JS: Logout handler via ENDPOINTS.auth.logout', js.includes('ENDPOINTS.auth.logout')],

  // 10. Cross-Page Sidebar Navigation Consistency
  ['Nav: dashboard.html links Data Barang to data-barang.html', dashboardHtml.includes('href="data-barang.html"') && dashboardHtml.includes('Data Barang')],
  ['Nav: laporan.html links Data Barang to data-barang.html', laporanHtml.includes('href="data-barang.html"') && laporanHtml.includes('Data Barang')],
  ['Nav: detail-opname.html links Data Barang to data-barang.html', detailOpnameHtml.includes('href="data-barang.html"') && detailOpnameHtml.includes('Data Barang')]
];

let passed = 0;
let failed = 0;

checks.forEach(([title, condition]) => {
  if (condition) {
    console.log(`[PASS] ${title}`);
    passed++;
  } else {
    console.error(`[FAIL] ${title}`);
    failed++;
  }
});

console.log('\n=============================================================================');
console.log(`DATA BARANG VERIFICATION SUMMARY: ${passed} Passed, ${failed} Failed`);
console.log('=============================================================================');

if (failed > 0) {
  process.exit(1);
} else {
  console.log('ALL DATA BARANG FIDELITY & INTEGRATION CHECKS PASSED PERFECTLY!\n');
  process.exit(0);
}

