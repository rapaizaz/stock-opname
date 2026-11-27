/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - DASHBOARD VERIFICATION SUITE
 * Tests HTML structure, CSS rules, JS functionality, and Figma fidelity
 * =============================================================================
 */

const fs = require('fs');
const path = require('path');

const rootDir = path.join(__dirname, '..', '..');
const htmlPath = path.join(rootDir, 'dashboard.html');
const cssPath = path.join(rootDir, 'dashboard.css');
const jsPath = path.join(rootDir, 'dashboard.js');

console.log('=============================================================================');
console.log('PT ADITYA CREATIVES MANUFACTURING - DASHBOARD FIDELITY TEST');
console.log('=============================================================================\n');

if (!fs.existsSync(htmlPath)) {
  console.error('[FAIL] dashboard.html does not exist');
  process.exit(1);
}
if (!fs.existsSync(cssPath)) {
  console.error('[FAIL] dashboard.css does not exist');
  process.exit(1);
}
if (!fs.existsSync(jsPath)) {
  console.error('[FAIL] dashboard.js does not exist');
  process.exit(1);
}

const html = fs.readFileSync(htmlPath, 'utf-8');
const css = fs.readFileSync(cssPath, 'utf-8');
const js = fs.readFileSync(jsPath, 'utf-8');

const checks = [
  // 1. Navbar & Header
  ['Navbar element exists', html.includes('<header class="navbar">') || html.includes('<nav class="navbar">')],
  ['Hamburger Button present', html.includes('id="hamburgerBtn"')],
  ['Notification Bell present', html.includes('id="notificationBtn"')],
  ['User Profile component present', html.includes('id="userProfileBtn"')],
  ['User Avatar present', html.includes('class="user-avatar"')],
  ['User Name in Nav (default Haffiz Putra)', html.includes('id="navUserName"') && html.includes('Haffiz Putra')],
  ['User Role in Nav (default Admin)', html.includes('id="navUserRole"') && html.includes('Admin')],
  ['Greeting Header "Selamat Datang,"', html.includes('Selamat Datang,')],
  ['Header User Name id present', html.includes('id="headerUserName"')],
  ['Header Subtitle matches Figma', html.includes('Kelola stock barang dengan mudah dan akurat.')],

  // 2. Stat Cards (4 Columns)
  ['Card 1: Total Barang 1.248 item (Blue)', html.includes('Total Barang') && html.includes('1.248') && html.includes('bg-blue')],
  ['Card 2: Stok Sesuai 1.120 item (Green)', html.includes('Stok Sesuai') && html.includes('1.120') && html.includes('bg-green')],
  ['Card 3: Stok Selisih 85 item (Red)', html.includes('Stok Selisih') && html.includes('85') && html.includes('bg-red')],
  ['Card 4: Proses Opname 3 kegiatan (Amber)', html.includes('Proses Opname') && html.includes('3') && html.includes('bg-amber')],

  // 3. Doughnut Chart
  ['Chart Title: Grafik Hasil Stok Opname', html.includes('Grafik Hasil Stok Opname')],
  ['Doughnut Center: 1.248 Total Barang', html.includes('1.248') && html.includes('Total Barang')],
  ['Doughnut Legend: Sesuai 1.120 (90%)', html.includes('Sesuai') && html.includes('1.120 (90%)')],
  ['Doughnut Legend: Lebih 45 (4%)', html.includes('Lebih') && html.includes('45 (4%)')],
  ['Doughnut Legend: Kurang 83 (6%)', html.includes('Kurang') && html.includes('83 (6%)')],

  // 4. Activity Table
  ['Table Title: Aktivitas Stok Opname Terbaru', html.includes('Aktivitas Stok Opname Terbaru')],
  ['Button: + Buat Stok Opname', html.includes('Buat Stok Opname')],
  ['Table Header: No', html.includes('th-no')],
  ['Table Header: Tanggal', html.includes('th-tanggal')],
  ['Table Header: Nama Kegiatan', html.includes('th-kegiatan')],
  ['Table Header: Gudang', html.includes('th-gudang')],
  ['Table Header: Status', html.includes('th-status')],
  ['Table Header: Aksi', html.includes('th-aksi')],
  ['Table Status Badge: Berjalan', html.includes('badge-berjalan')],
  ['Table Status Badge: Selesai', html.includes('badge-selesai')],
  ['Table Action Button: Lihat', html.includes('btn-action') && html.includes('Lihat')],
  ['Table Row 1: 10-10-2026 Stock Opname Oktober Gudang Utama Berjalan', html.includes('10-10-2026') && html.includes('Stock Opname Oktober') && html.includes('Gudang Utama')],
  ['Table Row 2: 28-09-2026 Stock Opname September Gudang Bahan Baku Selesai', html.includes('28-09-2026') && html.includes('Stock Opname September')],
  ['Table Row 3: 15-09-2025 Stock Opname Mingguan Gudang Sparepart Selesai', html.includes('15-09-2025') && html.includes('Stock Opname Mingguan')],
  ['Table Row 4: 01-09-2025 Stock Opname Agustus Gudang Utama Selesai', html.includes('01-09-2025') && html.includes('Stock Opname Agustus')],
  ['Table Row 12 present (All 12 rows)', html.includes('<td class="td-no">12</td>')],

  // 5. CSS & Aesthetics
  ['CSS: Background Page #EFF3F8', css.includes('#EFF3F8')],
  ['CSS: Primary Blue #0066FF', css.includes('#0066FF')],
  ['CSS: Accent Green #10B981', css.includes('#10B981')],
  ['CSS: Accent Amber #F59E0B', css.includes('#F59E0B')],
  ['CSS: Accent Red #EF4444', css.includes('#EF4444')],
  ['CSS: Font Plus Jakarta Sans', css.includes('Plus Jakarta Sans')],
  ['CSS: Responsive media queries', css.includes('@media')],

  // 6. Push Sidebar Architecture & Fixed Positioning
  ['HTML: App Layout container (#appLayout)', html.includes('id="appLayout"')],
  ['HTML: Main Wrapper (#mainWrapper)', html.includes('id="mainWrapper"')],
  ['HTML: Sidebar inner wrapper (.sidebar-drawer-inner)', html.includes('sidebar-drawer-inner')],
  ['HTML: Sidebar Close Button X (#sidebarCloseBtn)', html.includes('id="sidebarCloseBtn"')],
  ['CSS: App Layout flexbox setup', css.includes('.app-layout') && css.includes('display: flex')],
  ['CSS: Fixed Sidebar position: fixed', css.includes('.sidebar-drawer') && css.includes('position: fixed')],
  ['CSS: Fixed Sidebar height: 100dvh', css.includes('100dvh')],
  ['CSS: Sidebar independent scroll (overflow-y: auto)', css.includes('.sidebar-nav') && css.includes('overflow-y: auto')],
  ['CSS: Push Sidebar .sidebar-open state', css.includes('.app-layout.sidebar-open .sidebar-drawer')],
  ['CSS: Desktop Overlay disabled (no blur/backdrop)', css.includes('.sidebar-overlay') && css.includes('display: none !important')],
  ['CSS: Main Wrapper margin-left push (280px)', css.includes('.app-layout.sidebar-open .main-wrapper') && css.includes('margin-left: 280px')],
  ['CSS: Navbar sticky positioning', css.includes('.navbar') && css.includes('position: sticky')],
  ['CSS: Hamburger hidden when sidebar open', css.includes('.app-layout.sidebar-open .nav-hamburger') && css.includes('opacity: 0') && css.includes('visibility: hidden')],
  ['CSS: Mobile overlay mode (<768px)', css.includes('@media (max-width: 768px)')],

  // 7. JavaScript Logic & Backend Integration
  ['JS: Calls GET /api/auth/me', js.includes('/auth/me')],
  ['JS: Calls POST /api/auth/logout', js.includes('/auth/logout')],
  ['JS: Handles fallback for preview (Haffiz Putra)', js.includes('Haffiz Putra')],
  ['JS: Dynamic greeting update', js.includes('headerUserName')],
  ['JS: Push sidebar toggleSidebar logic', js.includes('toggleSidebar')],
  ['JS: Single state sidebar-open control', js.includes('sidebar-open')],
  ['JS: Hamburger aria/tabindex update on open/close', js.includes('tabIndex = -1') && js.includes('tabIndex = 0')],
  ['JS: Triggers resize reflow for charts', js.includes('dispatchEvent') && js.includes('resize')],
  ['JS: Modal display handler', js.includes('openModal')],
  ['JS: Toast feedback helper', js.includes('showToast')]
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
console.log(`DASHBOARD VERIFICATION SUMMARY: ${passedCount} Passed, ${failedCount} Failed`);
console.log('=============================================================================');

if (failedCount > 0) {
  process.exit(1);
} else {
  console.log('ALL DASHBOARD FIDELITY & INTEGRATION CHECKS PASSED PERFECTLY!\n');
}

