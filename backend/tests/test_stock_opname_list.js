/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - STOCK OPNAME LIST TEST SUITE
 * Phase 02.1 - Verification for stock-opname.html, CSS, JS & Navigation
 * =============================================================================
 */

const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '../../');
const htmlPath = path.join(rootDir, 'stock-opname.html');
const cssPath = path.join(rootDir, 'stock-opname.css');
const jsPath = path.join(rootDir, 'stock-opname.js');

console.log('=============================================================================');
console.log('PT ADITYA CREATIVES MANUFACTURING - STOCK OPNAME LIST TEST SUITE');
console.log('=============================================================================\n');

if (!fs.existsSync(htmlPath)) {
  console.error('[FAIL] stock-opname.html does not exist');
  process.exit(1);
}
if (!fs.existsSync(cssPath)) {
  console.error('[FAIL] stock-opname.css does not exist');
  process.exit(1);
}
if (!fs.existsSync(jsPath)) {
  console.error('[FAIL] stock-opname.js does not exist');
  process.exit(1);
}

const html = fs.readFileSync(htmlPath, 'utf8');
const css = fs.readFileSync(cssPath, 'utf8');
const js = fs.readFileSync(jsPath, 'utf8');

const checks = [
  // 1. Layout & Architecture
  ['Layout: Unified #appLayout present', html.includes('id="appLayout"')],
  ['Layout: Fixed Sidebar present', html.includes('id="sidebarDrawer"')],
  ['Layout: Stock Opname active in sidebar', html.includes('class="nav-item active"') && html.includes('stock-opname.html')],
  ['Layout: Dashboard link in sidebar', html.includes('href="dashboard.html"')],
  ['Layout: Data Barang link in sidebar', html.includes('href="data-barang.html"')],
  ['Layout: Gudang link in sidebar', html.includes('href="gudang.html"')],
  ['Layout: Laporan link in sidebar', html.includes('href="laporan.html"')],
  ['Layout: Persetujuan menu item present (hidden by default)', html.includes('id="navPersetujuanItem"')],
  ['Layout: Manage User menu item present (hidden by default)', html.includes('id="navManageUserItem"')],
  ['Layout: Close button in sidebar', html.includes('id="sidebarCloseBtn"')],
  ['Layout: Mobile overlay container present', html.includes('id="sidebarOverlay"')],

  // 2. Navbar & User Profile
  ['Navbar: Hamburger button present', html.includes('id="hamburgerBtn"')],
  ['Navbar: Search input pill removed from navbar', !html.includes('id="navbarSearchInput"') && !html.includes('Cari data stok, kode barang...')],
  ['Navbar: Notification bell present', html.includes('id="notificationBtn"')],
  ['Navbar: User profile dropdown present', html.includes('id="userProfileBtn"')],
  ['Navbar: User profile name & role placeholders', html.includes('id="navUserName"') && html.includes('id="navUserRole"')],

  // 3. Page Header
  ['Header: Title "Stock Opname"', html.includes('page-main-title') && html.includes('Stock Opname')],
  ['Header: Description present', html.includes('Kelola dan pantau kegiatan pemeriksaan stok barang')],
  ['Header: Button "+ Buat Kegiatan" present', html.includes('id="btnOpenCreateModal"') && html.includes('Buat Kegiatan')],

  // 4. Four Summary Cards Grid
  ['Summary Cards: Grid container present', html.includes('opname-summary-grid')],
  ['Summary Card 1: Total Kegiatan container', html.includes('card-total') && html.includes('id="statTotalKegiatan"')],
  ['Summary Card 2: Berjalan container', html.includes('card-running') && html.includes('id="statBerjalan"')],
  ['Summary Card 3: Menunggu Persetujuan container', html.includes('card-pending') && html.includes('id="statMenunggu"')],
  ['Summary Card 4: Selesai container', html.includes('card-completed') && html.includes('id="statSelesai"')],

  // 5. Filter Toolbar
  ['Toolbar: Container present', html.includes('opname-filter-bar')],
  ['Toolbar: Search input present', html.includes('id="searchActivityInput"')],
  ['Toolbar: Warehouse filter dropdown present', html.includes('id="filterWarehouse"')],
  ['Toolbar: Status filter dropdown present', html.includes('id="filterStatus"')],
  ['Toolbar: Period filter dropdown present', html.includes('id="filterPeriod"')],
  ['Toolbar: Refresh button present', html.includes('id="btnRefresh"')],

  // 6. Main Data Table
  ['Table: Table card container present', html.includes('opname-table-card')],
  ['Table Header: No', html.includes('No') && html.includes('<th')],
  ['Table Header: Nama Kegiatan', html.includes('Nama Kegiatan') && html.includes('<th')],
  ['Table Header: Gudang', html.includes('Gudang') && html.includes('<th')],
  ['Table Header: Area / Rak', html.includes('Area / Rak') && html.includes('<th')],
  ['Table Header: Tanggal', html.includes('Tanggal') && html.includes('<th')],
  ['Table Header: PIC Operator', html.includes('PIC Operator') && html.includes('<th')],
  ['Table Header: Status', html.includes('Status') && html.includes('<th')],
  ['Table Header: Aksi', html.includes('Aksi') && html.includes('<th')],
  ['Table: Dynamic Table Body present', html.includes('id="opnameListTableBody"')],
  ['Table: Empty state container present', html.includes('id="listEmptyState"')],
  ['Table: Reset filter button present', html.includes('id="btnResetList"')],

  // 7. Pagination
  ['Pagination: Container present', html.includes('id="opnamePaginationBar"')],
  ['Pagination: Summary info present', html.includes('id="paginationSummary"')],
  ['Pagination: Controls present', html.includes('id="paginationControls"')],

  // 8. Modal Buat Kegiatan
  ['Modal: Backdrop & dialog present', html.includes('id="modalCreateOpname"')],
  ['Modal: Title "Buat Kegiatan Stock Opname"', html.includes('Buat Kegiatan Stock Opname')],
  ['Modal: Form present', html.includes('id="createOpnameForm"')],
  ['Modal: Nama Kegiatan input', html.includes('id="createTitle"')],
  ['Modal: Gudang select input', html.includes('id="createWarehouse"')],
  ['Modal: Periode input', html.includes('id="createPeriod"')],
  ['Modal: Tanggal input', html.includes('id="createDate"')],
  ['Modal: Catatan textarea', html.includes('id="createNotes"')],
  ['Modal: Submit button', html.includes('id="btnSubmitCreateOpname"')],

  // 9. CSS Verification
  ['CSS: 4-Column summary cards grid', css.includes('grid-template-columns: repeat(4, 1fr)')],
  ['CSS: Summary card icons colors (blue, amber, purple, green)',
    css.includes('.icon-blue') && css.includes('.icon-amber') && css.includes('.icon-purple') && css.includes('.icon-green')],
  ['CSS: Status badge colors (badge-menunggu, badge-berjalan, badge-selesai)',
    css.includes('.badge-menunggu') && css.includes('.badge-berjalan') && css.includes('.badge-selesai')],
  ['CSS: Primary action button styling', css.includes('.btn-action-primary')],
  ['CSS: Modal backdrop & dialog animation', css.includes('.modal-backdrop') && css.includes('.modal-dialog')],
  ['CSS: Responsive media queries', css.includes('@media (max-width: 1024px)') && css.includes('@media (max-width: 640px)')],
  ['CSS: Hamburger hidden when sidebar open', css.includes('.app-layout.sidebar-open .nav-hamburger') && css.includes('display: none !important')],
  ['CSS: Hamburger visible when sidebar closed', css.includes('.app-layout:not(.sidebar-open) .nav-hamburger')],
  ['CSS: Main-wrapper push layout transition', css.includes('transition: margin-left') && css.includes('margin-left: 280px')],

  // 10. JS Controller Verification
  ['JS: Centralized API config integration', js.includes('window.OSTOCK_API_CONFIG.apiFetch')],
  ['JS: Fetches opname sessions from /opname/sessions', js.includes('/opname/sessions')],
  ['JS: Populates summary cards dynamically', js.includes('renderSummaryCards') && js.includes('statTotalKegiatan')],
  ['JS: 5 items per page default pagination', js.includes('limit: 5')],
  ['JS: Formats status badges with icons', js.includes('formatStatusBadge') && js.includes('badge-berjalan')],
  ['JS: Action links navigate to detail-opname.html?id=', js.includes('detail-opname.html?id=')],
  ['JS: Action button shows Lanjutkan for running, Detail for others', js.includes('Lanjutkan') && js.includes('Detail')],
  ['JS: Operator-only RBAC for + Buat Kegiatan button', js.includes('role === \'operator\'') && js.includes('btnOpenCreateModal')],
  ['JS: Modal form submit handles POST /opname/sessions', js.includes('POST') && js.includes('createOpnameForm')],
  ['JS: Warehouse list loaded from /warehouses', js.includes('/warehouses')],
  ['JS: Search debounce implemented', js.includes('searchDebounceTimer')],
  ['JS: Toast feedback notifications', js.includes('showToast')],
  ['JS: Push sidebar toggle and setSidebarOpen implemented', js.includes('setSidebarOpen') && js.includes('toggleSidebar') && js.includes('hamburgerBtn')]
];

// 11. Cross-Page Sidebar Consistency Verification
const pagesToCheck = [
  'dashboard.html',
  'stock-opname.html',
  'detail-opname.html',
  'data-barang.html',
  'gudang.html',
  'persetujuan.html',
  'laporan.html',
  'manage-user.html',
  'profile.html'
];

pagesToCheck.forEach(page => {
  const pageFile = path.join(rootDir, page);
  if (fs.existsSync(pageFile)) {
    const pageHtml = fs.readFileSync(pageFile, 'utf8');
    const linksToStockOpname = pageHtml.includes('href="stock-opname.html"');
    checks.push([`Nav [${page}]: Stock Opname points to stock-opname.html`, linksToStockOpname]);
  }
});

// Run checks
let passed = 0;
let failed = 0;

checks.forEach(([name, condition]) => {
  if (condition) {
    console.log(`[PASS] ${name}`);
    passed++;
  } else {
    console.error(`[FAIL] ${name}`);
    failed++;
  }
});

console.log('\n=============================================================================');
console.log(`STOCK OPNAME TEST SUMMARY: ${passed} Passed, ${failed} Failed`);
console.log('=============================================================================');

if (failed > 0) {
  process.exit(1);
} else {
  console.log('STOCK OPNAME MAIN PAGE SUITE PASSED SUCCESSFULLY!\n');
}
