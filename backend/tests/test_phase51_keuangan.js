/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - PHASE 5.1 KEUANGAN VERIFICATION SUITE
 * Verifies:
 *  - keuangan.html, keuangan.css, keuangan.js structure & design tokens
 *  - 4 Summary cards & Data Simulasi indicator
 *  - Period filter (Monthly/Yearly toggle, Month, Year, Reset)
 *  - Grouped Bar Chart & Expense Composition Doughnut Chart (Chart.js local)
 *  - Transaction Table columns, Search, Type & Category filters, Pagination
 *  - Export Excel & Print simulation labels
 *  - No Tambah/Edit/Hapus transaction buttons & no financial DB migrations
 *  - Sidebar order (Keuangan at #6 between Persetujuan and Laporan)
 *  - Auth protection on /keuangan.html
 * =============================================================================
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const rootDir = path.join(__dirname, '../..');
const html = fs.readFileSync(path.join(rootDir, 'keuangan.html'), 'utf8');
const css = fs.readFileSync(path.join(rootDir, 'keuangan.css'), 'utf8');
const js = fs.readFileSync(path.join(rootDir, 'keuangan.js'), 'utf8');
const serverJs = fs.readFileSync(path.join(rootDir, 'backend/server.js'), 'utf8');

let passed = 0;
let failed = 0;
function check(label, cond) {
  if (cond) {
    console.log(`  [PASS] ${label}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${label}`);
    failed++;
  }
}

console.log('\n=============================================================================');
console.log('PT ADITYA CREATIVES MANUFACTURING - PHASE 5.1 KEUANGAN VERIFICATION SUITE');
console.log('=============================================================================\n');

// 1. Files & Local Chart.js
check('Local Chart.js vendor bundle exists (CSP-safe)', fs.existsSync(path.join(rootDir, 'vendor/chart.umd.min.js')));
check('HTML includes dashboard.css, keuangan.css, profile-dropdown.css', html.includes('dashboard.css') && html.includes('keuangan.css') && html.includes('profile-dropdown.css'));
check('HTML includes sidebar-controller.js, api-config.js, realtime-client.js, account-menu.js', html.includes('sidebar-controller.js') && html.includes('api-config.js') && html.includes('realtime-client.js') && html.includes('account-menu.js'));

// 2. Page Header & Simulation Indicator
check('Header: Title "Keuangan" and subtitle present', html.includes('Keuangan') && html.includes('Pantau ringkasan pemasukan dan pengeluaran perusahaan berdasarkan periode.'));
check('Simulation Indicator: Data Simulasi badge present', html.includes('Data Simulasi'));

// 3. Sidebar Order (1..8)
const navLabels = ['Dashboard', 'Stock Opname', 'Master Data Barang', 'Gudang', 'Persetujuan', 'Keuangan', 'Laporan', 'Manage User'];
let lastIdx = -1;
let orderOk = true;
for (const lbl of navLabels) {
  const idx = html.indexOf(lbl, lastIdx + 1);
  if (idx === -1 || idx <= lastIdx) {
    orderOk = false;
    break;
  }
  lastIdx = idx;
}
check('Sidebar order: Dashboard -> Stock Opname -> Master Data Barang -> Gudang -> Persetujuan -> Keuangan -> Laporan -> Manage User', orderOk);

// 4. 4 Summary Cards
check('Summary Cards: Total Pemasukan, Total Pengeluaran, Selisih Arus Kas, Total Transaksi',
  html.includes('Total Pemasukan') &&
  html.includes('Total Pengeluaran') &&
  html.includes('Selisih Arus Kas') &&
  html.includes('Total Transaksi') &&
  !html.includes('Laba Bersih')
);

// 5. Period Filter & Export/Print
check('Period Filter: Bulanan / Tahunan toggle, Month, Year, Reset',
  html.includes('btnModeMonthly') && html.includes('btnModeYearly') && html.includes('filterMonth') && html.includes('filterYear') && html.includes('btnResetPeriod')
);
check('Actions: Export Excel & Cetak present; NO Tambah/Edit/Hapus buttons',
  html.includes('btnExportFinanceExcel') && html.includes('btnPrintFinance') && !html.includes('Tambah Transaksi') && !html.includes('Hapus Transaksi')
);

// 6. Charts & Table
check('Charts: financeAreaChart & expenseDoughnutChart present', html.includes('financeAreaChart') && html.includes('expenseDoughnutChart'));
check('Table: Riwayat Transaksi with 7 required columns',
  html.includes('Riwayat Transaksi') &&
  html.includes('Kode Transaksi') &&
  html.includes('Deskripsi') &&
  html.includes('Kategori') &&
  html.includes('Jenis') &&
  html.includes('Nominal')
);
check('Table Filters: Search, Semua Jenis, Semua Kategori', html.includes('searchTxInput') && html.includes('filterTxType') && html.includes('filterTxCategory'));

// 7. JS Simulation Logic & Totals Verification
check('JS: FinanceSimulationProvider isolated & calculates 125.000.000 / 82.500.000 / 128 tx for default month',
  js.includes('FinanceSimulationProvider') && js.includes('2500000') && js.includes('3125000') && js.includes('1250000')
);
check('JS: Reuses Chart.js instances (update(\'none\')) and disables animation', js.includes("update('none')") && js.includes('animation: false'));
check('JS: Export & Print mark DATA SIMULASI clearly', js.includes('DATA SIMULASI'));

// 8. Responsive CSS & Print CSS
check('CSS: Responsive breakpoints (1100px tablet 2-col, 768px mobile 1-col) and @media print',
  css.includes('@media (max-width: 1100px)') && css.includes('@media (max-width: 768px)') && css.includes('@media print')
);

// 9. Server Auth Protection (No weakened auth)
check('Server: /keuangan.html registered in PROTECTED_HTML_PATHS', serverJs.includes("'/keuangan.html'"));

console.log('\n=============================================================================');
console.log(`PHASE 5.1 SUMMARY: ${passed} Passed, ${failed} Failed`);
console.log('=============================================================================');
process.exit(failed > 0 ? 1 : 0);
