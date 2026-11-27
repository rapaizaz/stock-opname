/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - LAPORAN STOK OPNAME VERIFICATION SUITE
 * Tests HTML structure, CSS styling, Mock dataset, Filter & Pagination logic
 * =============================================================================
 */

const fs = require('fs');
const path = require('path');

const rootDir = path.join(__dirname, '..', '..');
const htmlPath = path.join(rootDir, 'laporan.html');
const cssPath = path.join(rootDir, 'laporan.css');
const jsPath = path.join(rootDir, 'laporan.js');

console.log('=============================================================================');
console.log('PT ADITYA CREATIVES MANUFACTURING - LAPORAN STOK OPNAME TEST SUITE');
console.log('=============================================================================\n');

if (!fs.existsSync(htmlPath)) {
  console.error('[FAIL] laporan.html does not exist');
  process.exit(1);
}
if (!fs.existsSync(cssPath)) {
  console.error('[FAIL] laporan.css does not exist');
  process.exit(1);
}
if (!fs.existsSync(jsPath)) {
  console.error('[FAIL] laporan.js does not exist');
  process.exit(1);
}

const html = fs.readFileSync(htmlPath, 'utf-8');
const css = fs.readFileSync(cssPath, 'utf-8');
const js = fs.readFileSync(jsPath, 'utf-8');

const checks = [
  // 1. Layout & Header
  ['Layout: Unified #appLayout present', html.includes('id="appLayout"')],
  ['Layout: Fixed Sidebar present', html.includes('id="sidebarDrawer"')],
  ['Layout: Laporan active in sidebar', html.includes('class="nav-item active"') && html.includes('laporan.html')],
  ['Layout: Dashboard link in sidebar', html.includes('href="dashboard.html"')],
  ['Header: Title "Laporan Stok Opname"', html.includes('Laporan Stok Opname')],
  ['Header: Subtitle "Lihat hasil stok opname dan ekspor laporan."', html.includes('Lihat hasil stok opname dan ekspor laporan.')],

  // 2. Filter Toolbar
  ['Filter: Periode input with default range', html.includes('id="filterPeriode"') && html.includes('01/10/2026 - 31/10/2026')],
  ['Filter: Gudang dropdown present', html.includes('id="filterGudang"') && html.includes('Semua Gudang')],
  ['Filter: Gudang options (Utama, Bahan Baku, Sparepart)', html.includes('Gudang Utama') && html.includes('Gudang Bahan Baku') && html.includes('Gudang Sparepart')],
  ['Filter: Search input present', html.includes('id="filterSearch"') && html.includes('Cari nama / kode barang...')],
  ['Button: Export Excel (green)', html.includes('id="btnExportExcel"') && html.includes('Export Excel')],
  ['Button: Cetak (blue)', html.includes('id="btnPrintReport"') && html.includes('Cetak')],
  ['Button: + Tambahkan (blue)', html.includes('id="btnAddItem"') && html.includes('Tambahkan')],

  // 3. 5 Summary Stat Cards
  ['Card 1: Total Item (1.248, Blue)', html.includes('Total Item') && html.includes('1.248') && html.includes('bg-blue')],
  ['Card 2: Sesuai (1.120, Green)', html.includes('Sesuai') && html.includes('1.120') && html.includes('bg-green')],
  ['Card 3: Kurang (83, Red)', html.includes('Kurang') && html.includes('83') && html.includes('bg-red')],
  ['Card 4: Lebih (45, Amber)', html.includes('Lebih') && html.includes('45') && html.includes('bg-amber')],
  ['Card 5: Total Selisih (128, Gray)', html.includes('Total Selisih') && html.includes('128') && html.includes('bg-gray')],

  // 4. Report Table Headers
  ['Table Header: No', html.includes('th-no')],
  ['Table Header: Kode Barang', html.includes('th-kode')],
  ['Table Header: Nama Barang', html.includes('th-nama')],
  ['Table Header: Gudang', html.includes('th-gudang')],
  ['Table Header: Stok Sistem', html.includes('th-sistem')],
  ['Table Header: Stok Fisik', html.includes('th-fisik')],
  ['Table Header: Selisih', html.includes('th-selisih')],
  ['Table Header: Keterangan', html.includes('th-keterangan')],

  // 5. CSS Styling & Responsive Design
  ['CSS: .laporan-filter-bar flex alignment', css.includes('.laporan-filter-bar') && css.includes('display: flex')],
  ['CSS: Green Export Excel #10B981', css.includes('.btn-action-excel') && css.includes('var(--accent-green)')],
  ['CSS: Blue Cetak #0066FF', css.includes('.btn-action-print') && css.includes('var(--primary-blue)')],
  ['CSS: 5-column grid .stat-grid-5', css.includes('.stat-grid-5') && css.includes('repeat(5, 1fr)')],
  ['CSS: Selisih negative (Red)', css.includes('.val-diff.diff-negative') && css.includes('var(--accent-red)')],
  ['CSS: Selisih positive (Green)', css.includes('.val-diff.diff-positive') && css.includes('var(--accent-green)')],
  ['CSS: Badge Kurang', css.includes('.badge-kurang')],
  ['CSS: Badge Lebih', css.includes('.badge-lebih')],
  ['CSS: Badge Tidak Diperiksa', css.includes('.badge-uninspected')],
  ['CSS: Badge Sesuai', css.includes('.badge-sesuai')],
  ['CSS: Pagination styling', css.includes('.pagination-container') && css.includes('.page-btn')],
  ['CSS: Media Queries for responsiveness', css.includes('@media (max-width: 992px)') && css.includes('@media (max-width: 640px)')],
  ['CSS: Print media styles (@media print)', css.includes('@media print')],

  // 6. JavaScript Dataset & Functional Logic (Phase 03 Live API Integration)
  ['JS: Real API integration /reports/opname', js.includes('/reports/opname')],
  ['JS: Excel export API integration', js.includes('/reports/opname/export')],
  ['JS: Warehouse dropdown live loading', js.includes('/warehouses')],
  ['JS: Dynamic summary cards update', js.includes('statTotalItem') && js.includes('statSesuai') && js.includes('statKurang')],
  ['JS: Warehouse dropdown filtering', js.includes('activeFilterGudang')],
  ['JS: Real-time search query filtering', js.includes('activeSearchQuery')],
  ['JS: Dynamic pagination calculation', js.includes('itemsPerPage') && js.includes('totalPages')],
  ['JS: Pagination page numbers and navigation', js.includes('prev-btn') && js.includes('next-btn')],
  ['JS: Excel export handler', js.includes('btnExportExcel') && js.includes('/reports/opname/export')],
  ['JS: Print report handler', js.includes('window.print()')],
  ['JS: Add item modal handler', js.includes('btnAddItem') && js.includes('openModal')],
  ['JS: User session (/api/auth/me) integration', js.includes('/auth/me')],
  ['JS: Push sidebar toggle synchronization', js.includes('sidebar-open') && js.includes('toggleSidebar')]
];

let passedCount = 0;
let failedCount = 0;

for (const [desc, condition] of checks) {
  if (condition) {
    console.log(`[PASS] ${desc}`);
    passedCount++;
  } else {
    console.error(`[FAIL] ${desc}`);
    failedCount++;
  }
}

console.log('\n=============================================================================');
console.log(`LAPORAN VERIFICATION SUMMARY: ${passedCount} Passed, ${failedCount} Failed`);
console.log('=============================================================================');

if (failedCount > 0) {
  process.exit(1);
} else {
  console.log('ALL LAPORAN FIDELITY & INTEGRATION CHECKS PASSED PERFECTLY!\n');
}

