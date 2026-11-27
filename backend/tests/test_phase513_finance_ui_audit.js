/**
 * Phase 5.1.3 — Full Finance UI Audit, Navbar, Overflow & Data Consistency Verification
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '../..');
let passed = 0;
let failed = 0;

function runTest(name, fn) {
  try {
    fn();
    console.log(`[PASS] ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`[FAIL] ${name}: ${err.message}`);
    failed += 1;
  }
}

const keuanganHtml = fs.readFileSync(path.join(ROOT, 'keuangan.html'), 'utf8');
const keuanganCss = fs.readFileSync(path.join(ROOT, 'keuangan.css'), 'utf8');
const keuanganJs = fs.readFileSync(path.join(ROOT, 'keuangan.js'), 'utf8');
const accountMenuJs = fs.readFileSync(path.join(ROOT, 'account-menu.js'), 'utf8');

runTest('keuangan.html uses shared navbar profile dropdown structure matching dashboard.html/persetujuan.html', () => {
  const requiredSelectors = [
    'class="nav-notification-wrapper"',
    'id="notificationBtn"',
    'class="notification-indicator"',
    'class="notification-dropdown" id="notificationDropdown"',
    'class="notification-header"',
    'id="notiBadgeCount"',
    'class="notification-list realtime-notif-list"',
    'class="user-profile-wrapper"',
    'class="user-profile" id="userProfileBtn"',
    'class="user-avatar"',
    'id="navUserName"',
    'id="navUserRole"',
    'class="user-profile-caret"',
    'class="user-dropdown" id="userDropdown"',
    'class="dropdown-header"',
    'id="dropdownUserAvatar"',
    'id="dropdownUserFullname"',
    'id="dropdownUserEmail"',
    'id="dropdownUserRole"',
    'id="btnViewProfile"',
    'id="btnViewSecurity"',
    'id="btnViewActivities"',
    'id="logoutBtn"'
  ];
  for (const token of requiredSelectors) {
    assert(keuanganHtml.includes(token), `Missing shared navbar token: ${token}`);
  }

  const forbiddenTokens = [
    'nav-profile-wrapper',
    'user-profile-btn',
    'dropdown-card profile-dropdown',
    'dropdown-card notification-dropdown',
    'Pengguna ACM',
    'user@adityacreatives.co.id'
  ];
  for (const bad of forbiddenTokens) {
    assert(!keuanganHtml.includes(bad), `Forbidden broken/hardcoded token still present: ${bad}`);
  }
});

runTest('keuangan.html sidebar marks only Keuangan active and loads shared scripts in order', () => {
  const activeMatches = keuanganHtml.match(/class="nav-item active"/g) || [];
  assert.strictEqual(activeMatches.length, 1, 'Expected exactly 1 active nav-item');
  assert(keuanganHtml.includes('<li class="nav-item active" id="navKeuanganItem">'), 'Keuangan must be the active item');
  assert(keuanganHtml.includes('id="navPersetujuanBadge"'), 'Missing navPersetujuanBadge');

  const idxApi = keuanganHtml.indexOf('src="api-config.js"');
  const idxRt = keuanganHtml.indexOf('src="realtime-client.js"');
  const idxAcc = keuanganHtml.indexOf('src="account-menu.js"');
  const idxKeu = keuanganHtml.indexOf('src="keuangan.js"');
  assert(idxApi !== -1 && idxRt > idxApi && idxAcc > idxRt && idxKeu > idxAcc, 'Scripts must load in order: api-config -> realtime-client -> account-menu -> keuangan');
});

runTest('keuangan.css uses valid dashboard.css tokens, prevents grid/flex overflow, and scopes styles cleanly', () => {
  const undefinedVars = ['--border-color', '--radius-lg', '--shadow-sm'];
  for (const v of undefinedVars) {
    assert(!keuanganCss.includes(v), `Undefined CSS variable ${v} found in keuangan.css`);
  }

  assert(keuanganCss.includes('var(--border-light)'), 'Must use --border-light');
  assert(keuanganCss.includes('var(--shadow-card)'), 'Must use --shadow-card');
  assert(keuanganCss.includes('.keuangan-header-row .page-title'), 'Must style .page-title');
  assert(keuanganCss.includes('.keuangan-header-row .page-subtitle'), 'Must style .page-subtitle');
  assert(keuanganCss.includes('grid-template-columns: minmax(0, 1.65fr) minmax(0, 1fr)'), 'Charts grid must use minmax(0, ...)');
  assert(keuanganCss.includes('.app-layout.sidebar-open .keuangan-charts-grid'), 'Must stack charts when sidebar open on medium screens');
  assert(keuanganCss.includes('.app-layout.sidebar-open .keuangan-stat-grid'), 'Must adjust stat grid when sidebar open on medium screens');
  assert(keuanganCss.includes('min-width: 0;'), 'Must apply min-width: 0 to flex/grid children');
  assert(keuanganCss.includes('overflow-x: auto;'), 'Table wrapper must allow local horizontal scroll');
});

runTest('keuangan.js and account-menu.js wire notification bell, shared approval badge, realtime updates, and chart resize', () => {
  assert(keuanganJs.includes('notificationBtn.addEventListener'), 'Missing notificationBtn toggle listener');
  assert(accountMenuJs.includes('refreshPendingApprovalBadge'), 'Missing shared refreshPendingApprovalBadge in account-menu.js');
  assert(accountMenuJs.includes('OSTOCK_REALTIME') && accountMenuJs.includes('rt.subscribe'), 'Missing OSTOCK_REALTIME subscription for approval badge in account-menu.js');
  assert(keuanganJs.includes('tvChartInstance.applyOptions'), 'Missing tvChartInstance resize');
  assert(keuanganJs.includes('doughnutChartInstance.resize()'), 'Missing doughnutChartInstance.resize()');
  assert(keuanganJs.includes('ctx.dataset.data'), 'Doughnut tooltip must compute sum dynamically from ctx.dataset.data');
});

console.log(`\nPHASE 5.1.3 AUDIT SUMMARY: ${passed} Passed, ${failed} Failed`);
process.exit(failed > 0 ? 1 : 0);
