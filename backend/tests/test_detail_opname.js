/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - DETAIL STOK OPNAME TEST SUITE (PHASE 02)
 * Tests HTML structure, CSS fidelity, 4 stat cards, 11-column table,
 * Classification badges, Multi-area display, Tabs, Filters & RBAC
 * =============================================================================
 */

const fs = require('fs');
const path = require('path');

const rootDir = path.join(__dirname, '..', '..');
const htmlPath = path.join(rootDir, 'detail-opname.html');
const cssPath = path.join(rootDir, 'detail-opname.css');
const jsPath = path.join(rootDir, 'detail-opname.js');

console.log('=============================================================================');
console.log('PT ADITYA CREATIVES MANUFACTURING - DETAIL STOCK OPNAME TEST SUITE');
console.log('=============================================================================\n');

if (!fs.existsSync(htmlPath)) {
  console.error('[FAIL] detail-opname.html does not exist');
  process.exit(1);
}
if (!fs.existsSync(cssPath)) {
  console.error('[FAIL] detail-opname.css does not exist');
  process.exit(1);
}
if (!fs.existsSync(jsPath)) {
  console.error('[FAIL] detail-opname.js does not exist');
  process.exit(1);
}

const html = fs.readFileSync(htmlPath, 'utf-8');
const css = fs.readFileSync(cssPath, 'utf-8');
const js = fs.readFileSync(jsPath, 'utf-8');

const checks = [
  // 1. Layout & Shared Architecture
  ['Layout: Unified #appLayout present', html.includes('id="appLayout"')],
  ['Layout: Fixed Sidebar present', html.includes('id="sidebarDrawer"')],
  ['Layout: Stock Opname active in sidebar', html.includes('class="nav-item active"') && (html.includes('stock-opname.html') || html.includes('detail-opname.html'))],
  ['Layout: Dashboard link in sidebar', html.includes('href="dashboard.html"')],
  ['Layout: Data Barang link in sidebar', html.includes('href="data-barang.html"')],
  ['Layout: Gudang link in sidebar', html.includes('href="gudang.html"')],
  ['Layout: Laporan link in sidebar', html.includes('href="laporan.html"')],
  ['Layout: Manage User link in sidebar', html.includes('id="navManageUserItem"')],
  ['Layout: Persetujuan link in sidebar', html.includes('id="navPersetujuanItem"')],

  // 2. Navbar & User Profile
  ['Navbar: Hamburger button present', html.includes('id="hamburgerBtn"')],
  ['Navbar: Search input present in navbar', html.includes('id="navbarSearchInput"')],
  ['Navbar: Notification bell present', html.includes('id="notificationBtn"')],
  ['Navbar: User profile dropdown present', html.includes('id="userProfileBtn"') && html.includes('id="userDropdown"')],

  // 3. Page Header & Back Navigation
  ['Header: Back button "Kembali" present', html.includes('id="btnBackToList"') && html.includes('Kembali')],
  ['Header: Category label "Stock Opname"', html.includes('class="opname-category"') && html.includes('Stock Opname')],
  ['Header: Main title "Detail Stock Opname"', html.includes('Detail Stock Opname')],
  ['Header: Dynamic Subtitle container present', html.includes('id="headerOpnameSubtitle"')],
  ['Header: Status badge pill present', html.includes('id="opnameStatusBadge"')],

  // 4. Two Overview Cards (Informasi Kegiatan & Ringkasan Hasil)
  ['Overview: Grid layout present', html.includes('class="detail-overview-grid"')],
  ['Card Left: Informasi Kegiatan title', html.includes('Informasi Kegiatan')],
  ['Card Left: Nama Kegiatan field', html.includes('id="infoNamaKegiatan"')],
  ['Card Left: Gudang field', html.includes('id="infoGudang"')],
  ['Card Left: Area / Rak field', html.includes('id="infoAreaRak"')],
  ['Card Left: Tanggal field', html.includes('id="infoTanggal"')],
  ['Card Left: PIC Operator field', html.includes('id="infoOperator"')],
  ['Card Right: Ringkasan Hasil title', html.includes('Ringkasan Hasil')],
  ['Card Right: Stat 1 - Barang Diperiksa', html.includes('id="statBarangDiperiksa"') && html.includes('Barang Diperiksa')],
  ['Card Right: Stat 2 - Barang Sesuai', html.includes('id="statBarangSesuai"') && html.includes('Barang Sesuai')],
  ['Card Right: Stat 3 - Barang Selisih', html.includes('id="statBarangSelisih"') && html.includes('Barang Selisih')],
  ['Card Right: Stat 4 - Belum Diperiksa', html.includes('id="statBelumDiperiksa"') && html.includes('Belum Diperiksa')],

  // 5. Tabs Navigation
  ['Tabs: Rincian Barang tab present', html.includes('id="tabRincianBarang"') && html.includes('Rincian Barang')],
  ['Tabs: Catatan Operator tab present', html.includes('id="tabCatatanOperator"') && html.includes('Catatan Operator')],
  ['Tabs: Content container for Rincian Barang', html.includes('id="tabContentRincian"')],
  ['Tabs: Content container for Catatan Operator', html.includes('id="tabContentCatatan"')],

  // 6. Filter Toolbar & Export Excel
  ['Toolbar: Search input present', html.includes('id="opnameSearchInput"')],
  ['Toolbar: Klasifikasi filter dropdown', html.includes('id="filterKlasifikasi"')],
  ['Toolbar: Status filter dropdown', html.includes('id="filterStatus"')],
  ['Toolbar: Export Excel button present', html.includes('id="btnExportExcel"') && html.includes('Export Excel')],

  // 7. 11-Column Table Headers
  ['Table Header: No', html.includes('th-no') && html.includes('>No<')],
  ['Table Header: Kode Barang', html.includes('th-kode') && html.includes('>Kode Barang<')],
  ['Table Header: Nama Barang', html.includes('th-nama') && html.includes('>Nama Barang<')],
  ['Table Header: Klasifikasi', html.includes('th-klasifikasi') && html.includes('>Klasifikasi<')],
  ['Table Header: Varian', html.includes('th-varian') && html.includes('>Varian<')],
  ['Table Header: Area / Rak', html.includes('th-area') && html.includes('>Area / Rak<')],
  ['Table Header: Stok Sistem', html.includes('th-sistem') && html.includes('>Stok Sistem<')],
  ['Table Header: Stok Fisik', html.includes('th-fisik') && html.includes('>Stok Fisik<')],
  ['Table Header: Selisih', html.includes('th-selisih') && html.includes('>Selisih<')],
  ['Table Header: Status', html.includes('th-status') && html.includes('>Status<')],
  ['Table Header: Aksi', html.includes('id="thAksiCol"') && html.includes('>Aksi<')],
  ['Table: Dynamic Table Body present', html.includes('id="opnameTableBody"')],

  // 8. Pagination Controls
  ['Pagination: Summary text present', html.includes('id="paginationSummary"')],
  ['Pagination: Controls container present', html.includes('id="paginationControls"')],

  // 9. Modal Edit Physical Count
  ['Modal: Backdrop & dialog structure', html.includes('id="opnameModalBackdrop"') && html.includes('class="modal-dialog"')],
  ['Modal: Form present', html.includes('id="opnameForm"')],
  ['Modal: Item info summary box', html.includes('class="modal-item-summary"')],
  ['Modal: Input physical qty', html.includes('id="inputFisik"')],
  ['Modal: Input notes / keterangan', html.includes('id="inputKeterangan"')],
  ['Modal: Submit & cancel buttons', html.includes('id="modalSubmitBtn"') && html.includes('id="modalCancelBtn"')],
  ['Modal: Difference preview', html.includes('id="modalDiffPreview"')],

  // 10. CSS Styling Fidelity
  ['CSS: Status pill colors', css.includes('.status-pill.status-pending') && css.includes('.status-pill.status-approved')],
  ['CSS: 2-Column overview grid', css.includes('.detail-overview-grid') && css.includes('1fr 1fr')],
  ['CSS: 4-Column metrics row', css.includes('.detail-metrics-row') && css.includes('repeat(4, 1fr)')],
  ['CSS: Metric box colors (examined, matched, diff, unexamined)', css.includes('.box-examined') && css.includes('.box-matched') && css.includes('.box-diff') && css.includes('.box-unexamined')],
  ['CSS: Classification badges (RM, WIP, FG)', css.includes('.badge-rm') && css.includes('.badge-wip') && css.includes('.badge-fg')],
  ['CSS: Discrepancy colors (negative red, positive green, zero neutral)', css.includes('.diff-negative') && css.includes('.diff-positive') && css.includes('.diff-zero')],
  ['CSS: Export Excel button', css.includes('.btn-export-excel')],
  ['CSS: Edit opname button', css.includes('.btn-edit-opname')],

  // 11. JavaScript Integration & Business Logic
  ['JS: Centralized API config integration', js.includes('OSTOCK_API_CONFIG') || js.includes('apiFetch')],
  ['JS: Fetches real opname session detail', js.includes('/opname/sessions/')],
  ['JS: No mock laptop ASUS data', !js.includes('Laptop ASUS') && !js.includes('gudang: 30')],
  ['JS: Supports mixed units formatting', js.includes('getUnitLabel') && js.includes('formatQuantity')],
  ['JS: Supports classification badges (RM, WIP, FG)', js.includes('getClassificationBadge')],
  ['JS: Filter by classification & status', js.includes('filterKlasifikasi') && js.includes('filterStatus')],
  ['JS: Pagination implemented (8 rows per page)', js.includes('rowsPerPage = 8')],
  ['JS: Tab switching (Rincian vs Catatan)', js.includes('tabRincianBarang') && js.includes('tabCatatanOperator')],
  ['JS: Operator-only count edit RBAC', js.includes('canOperatorEdit') && js.includes('userRole === \'operator\'')],
  ['JS: Excel export handler implemented', js.includes('btnExportExcel') && js.includes('/export')]
];

let passed = 0;
let failed = 0;

checks.forEach(([title, ok]) => {
  if (ok) {
    passed++;
    console.log(`[PASS] ${title}`);
  } else {
    failed++;
    console.error(`[FAIL] ${title}`);
  }
});

console.log('\n=============================================================================');
console.log(`TEST SUMMARY: ${passed} Passed, ${failed} Failed`);
console.log('=============================================================================');

if (failed > 0) {
  process.exit(1);
} else {
  console.log('DETAIL STOCK OPNAME SUITE PASSED SUCCESSFULLY!\n');
}
