/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - PHASE 5.1.2 GLOBAL FINANCE NAV SUITE
 * Verifies:
 *  1. All 10 authenticated HTML pages contain #navKeuanganItem -> keuangan.html
 *     in exact sidebar order (after Persetujuan, before Laporan) and load account-menu.js.
 *  2. account-menu.js controls #navKeuanganItem exclusively for role === 'pimpinan'.
 *  3. sidebar-controller.js has no preview flag hiding #navKeuanganItem.
 *  4. Server-side RBAC on GET /keuangan.html:
 *     - Unauthenticated -> 302 /index.html
 *     - Admin -> 403 Forbidden
 *     - Operator -> 403 Forbidden
 *     - Pimpinan -> 200 OK
 * =============================================================================
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { pool } = require('../config/database');
const app = require('../server');

const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || 'AdityaAdmin#2026!';
const TEMP_PASSWORD = 'TempPhase512@2026!';
const USER_PASSWORD = 'UserPhase512@2026!';
const SUFFIX = String(Date.now()).slice(-6);
const rootDir = path.join(__dirname, '../..');

let server;
let baseUrl;
const createdUserIds = [];

function makeRequest(method, reqPath, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(reqPath, baseUrl);
    const bodyStr = body !== null ? JSON.stringify(body) : null;
    const reqHeaders = { ...headers };
    if (bodyStr !== null && !reqHeaders['Content-Type']) {
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = Buffer.byteLength(bodyStr);
    }
    const req = http.request(url, { method, headers: reqHeaders }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let parsed = raw;
        try { parsed = JSON.parse(raw); } catch (_e) {}
        resolve({ statusCode: res.statusCode, headers: res.headers, data: parsed });
      });
    });
    req.on('error', reject);
    if (bodyStr !== null) req.write(bodyStr);
    req.end();
  });
}

async function loginAs(username, password) {
  const res = await makeRequest('POST', '/api/auth/login', { username, password });
  assert.strictEqual(res.statusCode, 200, `Login failed for ${username}`);
  const setCookie = res.headers['set-cookie'];
  const cookie = Array.isArray(setCookie) ? setCookie.map((c) => c.split(';')[0]).join('; ') : '';
  const csrfRes = await makeRequest('GET', '/api/auth/csrf-token', null, { Cookie: cookie });
  return { cookie, csrfToken: csrfRes.data.csrfToken, user: res.data.user };
}

async function createActivatedUser(adminSession, { name, username, role, area_gudang = null }) {
  const cr = await makeRequest(
    'POST',
    '/api/users',
    {
      name,
      username,
      email: `${username}@adityacreatives.co.id`,
      role,
      area_gudang,
      temporaryPassword: TEMP_PASSWORD,
      confirmPassword: TEMP_PASSWORD
    },
    { Cookie: adminSession.cookie, 'x-csrf-token': adminSession.csrfToken }
  );
  assert.strictEqual(cr.statusCode, 201);
  const uid = cr.data.user.id;
  createdUserIds.push(uid);

  const l1 = await loginAs(username, TEMP_PASSWORD);
  await makeRequest(
    'POST',
    '/api/auth/change-temporary-password',
    { currentPassword: TEMP_PASSWORD, newPassword: USER_PASSWORD, confirmPassword: USER_PASSWORD },
    { Cookie: l1.cookie, 'x-csrf-token': l1.csrfToken }
  );
  return loginAs(username, USER_PASSWORD);
}

async function runTests() {
  let passed = 0;
  let failed = 0;
  const pass = (m) => { console.log(`  [PASS] ${m}`); passed++; };
  const fail = (m, e) => { console.error(`  [FAIL] ${m}: ${e.message || e}`); failed++; };

  console.log('\n=============================================================================');
  console.log('PT ADITYA CREATIVES MANUFACTURING - PHASE 5.1.2 FINANCE NAVIGATION SUITE');
  console.log('=============================================================================\n');

  try {
    // 1. Static verification across all 10 HTML pages
    const pages = [
      'dashboard.html', 'stock-opname.html', 'detail-opname.html',
      'data-barang.html', 'gudang.html', 'persetujuan.html',
      'keuangan.html', 'laporan.html', 'manage-user.html', 'profile.html'
    ];
    for (const pg of pages) {
      const html = fs.readFileSync(path.join(rootDir, pg), 'utf8');
      assert.ok(html.includes('id="navKeuanganItem"'), `${pg} missing #navKeuanganItem`);
      assert.ok(html.includes('href="keuangan.html"'), `${pg} missing href="keuangan.html"`);
      assert.ok(html.includes('account-menu.js'), `${pg} missing account-menu.js`);
      const pIdx = html.indexOf('id="navPersetujuanItem"');
      const kIdx = html.indexOf('id="navKeuanganItem"');
      const lIdx = html.indexOf('href="laporan.html"');
      assert.ok(pIdx !== -1 && kIdx > pIdx && lIdx > kIdx, `${pg} sidebar order wrong for Keuangan`);
    }
    pass('All 10 HTML pages contain #navKeuanganItem -> keuangan.html in exact order & load account-menu.js');

    const accJs = fs.readFileSync(path.join(rootDir, 'account-menu.js'), 'utf8');
    const sbJs = fs.readFileSync(path.join(rootDir, 'sidebar-controller.js'), 'utf8');
    assert.ok(accJs.includes("navKeuanganItem.style.display = normalizedRole === 'pimpinan' ? 'block' : 'none'"));
    assert.ok(!sbJs.includes('ostock.finance.preview'), 'sidebar-controller.js must not gate Keuangan behind preview flag');
    pass('account-menu.js enforces Pimpinan-only visibility & sidebar-controller.js has no preview flag gate');

    // 2. Live Express HTTP RBAC tests
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const unauthRes = await makeRequest('GET', '/keuangan.html');
    assert.strictEqual(unauthRes.statusCode, 302);
    assert.strictEqual(unauthRes.headers.location, '/index.html');
    pass('Unauthenticated GET /keuangan.html redirects (302 -> /index.html)');

    const adminSession = await loginAs('acm.admin', ADMIN_PASSWORD);
    const opSession = await createActivatedUser(adminSession, {
      name: `Op 512 ${SUFFIX}`, username: `op.512.${SUFFIX}`, role: 'operator', area_gudang: 'Gudang Utama'
    });
    const pimpSession = await createActivatedUser(adminSession, {
      name: `Pimp 512 ${SUFFIX}`, username: `pimp.512.${SUFFIX}`, role: 'pimpinan'
    });

    const adminRes = await makeRequest('GET', '/keuangan.html', null, { Cookie: adminSession.cookie });
    assert.strictEqual(adminRes.statusCode, 403);
    pass('Admin GET /keuangan.html denied (403 Forbidden)');

    const opRes = await makeRequest('GET', '/keuangan.html', null, { Cookie: opSession.cookie });
    assert.strictEqual(opRes.statusCode, 403);
    pass('Operator GET /keuangan.html denied (403 Forbidden)');

    const pimpRes = await makeRequest('GET', '/keuangan.html', null, { Cookie: pimpSession.cookie });
    assert.strictEqual(pimpRes.statusCode, 200);
    assert.ok(String(pimpRes.data).includes('<title>Keuangan - PT Aditya Creatives Manufacturing</title>'));
    pass('Pimpinan GET /keuangan.html allowed (200 OK)');
  } catch (e) {
    fail('Phase 5.1.2 verification', e);
  } finally {
    for (const uid of createdUserIds) {
      await pool.query('DELETE FROM audit_logs WHERE actor_id = ?', [uid]).catch(() => {});
      await pool.query('DELETE FROM users WHERE id = ?', [uid]).catch(() => {});
    }
    if (server) server.close();
  }

  console.log('\n=============================================================================');
  console.log(`PHASE 5.1.2 SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log('=============================================================================');
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
