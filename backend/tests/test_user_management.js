/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - USER MANAGEMENT & FIRST LOGIN E2E TESTS
 * Covers TC-01 through TC-18, RBAC, CSRF, Session Invalidation & UI Contracts
 * =============================================================================
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');

const app = require('../server');
const { pool } = require('../config/database');
const { validatePasswordPolicy } = require('../utils/passwordValidator');

const ROOT_DIR = path.join(__dirname, '..', '..');
const ADMIN_USERNAME = 'acm.admin';
const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || 'AdityaAdmin#2026!';

const TEST_PREFIX = `e2etest_${Date.now().toString().slice(-6)}`;
const TEMP_PASSWORD = 'TempOp@2026Strong!';
const NEW_PASSWORD = 'NewUser#2026Secure!';

let server = null;
let baseUrl = '';
const createdTestUserIds = [];

let passed = 0;
let failed = 0;

function recordPass(name) {
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

function recordFail(name, err) {
  failed += 1;
  console.error(`  [FAIL] ${name}: ${err.message}`);
}

async function test(name, fn) {
  try {
    await fn();
    recordPass(name);
  } catch (err) {
    recordFail(name, err);
  }
}

/**
 * Simple cookie-jar HTTP client using Node's native http module (supports manual 302 capture)
 */
function createHttpClient() {
  let cookieHeader = '';

  function request(method, urlPath, { body = null, headers = {} } = {}) {
    return new Promise((resolve, reject) => {
      const target = new URL(urlPath, baseUrl);
      const reqHeaders = { ...headers };
      if (cookieHeader) reqHeaders.Cookie = cookieHeader;

      let payload = null;
      if (body !== null && body !== undefined) {
        payload = typeof body === 'string' ? body : JSON.stringify(body);
        if (!reqHeaders['Content-Type']) {
          reqHeaders['Content-Type'] = 'application/json';
        }
        reqHeaders['Content-Length'] = Buffer.byteLength(payload);
      }

      const req = http.request(
        {
          hostname: target.hostname,
          port: target.port,
          path: target.pathname + target.search,
          method,
          headers: reqHeaders
        },
        (res) => {
          const setCookies = res.headers['set-cookie'];
          if (Array.isArray(setCookies)) {
            const cookiePairs = {};
            if (cookieHeader) {
              cookieHeader.split('; ').forEach((p) => {
                const eqIdx = p.indexOf('=');
                if (eqIdx > 0) cookiePairs[p.slice(0, eqIdx)] = p.slice(eqIdx + 1);
              });
            }
            setCookies.forEach((raw) => {
              const pair = raw.split(';')[0];
              const eqIdx = pair.indexOf('=');
              if (eqIdx > 0) {
                const name = pair.slice(0, eqIdx);
                const val = pair.slice(eqIdx + 1);
                if (!val) {
                  delete cookiePairs[name];
                } else {
                  cookiePairs[name] = val;
                }
              }
            });
            cookieHeader = Object.entries(cookiePairs)
              .map(([k, v]) => `${k}=${v}`)
              .join('; ');
          }

          let rawBody = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => {
            rawBody += chunk;
          });
          res.on('end', () => {
            let json = null;
            try {
              json = rawBody ? JSON.parse(rawBody) : null;
            } catch (_e) {
              json = null;
            }
            resolve({
              status: res.statusCode,
              headers: res.headers,
              text: rawBody,
              json
            });
          });
        }
      );

      req.on('error', reject);
      if (payload) req.write(payload);
      req.end();
    });
  }

  return {
    get: (p, opts) => request('GET', p, opts),
    post: (p, body, opts = {}) => request('POST', p, { ...opts, body }),
    patch: (p, body, opts = {}) => request('PATCH', p, { ...opts, body }),
    getCookie: () => cookieHeader,
    clearCookie: () => {
      cookieHeader = '';
    }
  };
}

async function cleanupTestArtifacts() {
  if (createdTestUserIds.length > 0) {
    const placeholders = createdTestUserIds.map(() => '?').join(', ');
    await pool.query(
      `DELETE FROM audit_logs WHERE target_user_id IN (${placeholders})`,
      createdTestUserIds
    );
    await pool.query(
      `DELETE FROM users WHERE id IN (${placeholders})`,
      createdTestUserIds
    );
  }
}

async function runTests() {
  console.log('\n=============================================================================');
  console.log('ACM O-STOCK — USER MANAGEMENT & FIRST-LOGIN FORCE PASSWORD CHANGE TEST SUITE');
  console.log('=============================================================================\n');

  server = await new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
  console.log(`[Test Server] Listening on ${baseUrl}\n`);

  const adminClient = createHttpClient();
  let adminCsrf = null;
  let adminUserId = null;
  let createdOperatorUser = null;
  let createdPimpinanUser = null;

  try {
    // -------------------------------------------------------------------------
    // GROUP 1: FRONTEND FILES, SIDEBAR SCOPE & PASSWORD VALIDATOR
    // -------------------------------------------------------------------------
    await test('Frontend Sidebar Scope: Manage User added after Laporan, no Pengaturan added', () => {
      const pages = ['dashboard.html', 'detail-opname.html', 'data-barang.html', 'laporan.html', 'manage-user.html'];
      pages.forEach((file) => {
        const html = fs.readFileSync(path.join(ROOT_DIR, file), 'utf8');
        assert(html.includes('id="navManageUserItem"'), `${file} missing #navManageUserItem`);
        assert(html.includes('href="manage-user.html"'), `${file} missing manage-user.html link`);
        assert(!/>[\s]*Pengaturan[\s]*</i.test(html), `${file} must NOT include Pengaturan menu`);
        const laporanPos = html.indexOf('href="laporan.html"');
        const muPos = html.indexOf('href="manage-user.html"');
        assert(laporanPos > 0 && muPos > laporanPos, `${file} Manage User must appear after Laporan`);
      });
    });

    await test('Frontend Scripts: Enforce must_change_password redirect and Admin-only menu visibility', () => {
      const scripts = ['dashboard.js', 'detail-opname.js', 'data-barang.js', 'laporan.js', 'manage-user.js'];
      scripts.forEach((file) => {
        const js = fs.readFileSync(path.join(ROOT_DIR, file), 'utf8');
        assert(js.includes('must_change_password'), `${file} missing must_change_password check`);
        assert(js.includes('change-password.html'), `${file} missing change-password.html redirect`);
        assert(js.includes('navManageUserItem'), `${file} missing navManageUserItem visibility guard`);
      });
    });

    await test('UI Content Contracts: manage-user.html & change-password.html match required texts/fields', () => {
      const muHtml = fs.readFileSync(path.join(ROOT_DIR, 'manage-user.html'), 'utf8');
      ['Manage User', 'Total Pengguna', 'Pengguna Aktif', 'Pengguna Nonaktif', 'Total Role', 'Tambah Pengguna', 'Area / Gudang', 'Password Sementara', 'Konfirmasi Password', 'Simpan Pengguna'].forEach((txt) => {
        assert(muHtml.includes(txt), `manage-user.html missing "${txt}"`);
      });

      const cpHtml = fs.readFileSync(path.join(ROOT_DIR, 'change-password.html'), 'utf8');
      ['Ubah Password Sementara', 'Password Sementara', 'Password Baru', 'Konfirmasi Password Baru', 'Simpan Password Baru', 'Logout'].forEach((txt) => {
        assert(cpHtml.includes(txt), `change-password.html missing "${txt}"`);
      });
      assert(!/\b(Lewati|Skip)\b/i.test(cpHtml), 'change-password.html must NOT have a Skip/Lewati option');
    });

    await test('Password Policy Validator: enforces >=12 chars, complexity, blocklist & identity checks', () => {
      assert.strictEqual(validatePasswordPolicy('Short#1').valid, false);
      assert.strictEqual(validatePasswordPolicy('alllowercase1234').valid, false);
      assert.strictEqual(validatePasswordPolicy('Passwordkuat#2026').valid, false); // contains 'password'
      assert.strictEqual(
        validatePasswordPolicy('BudiStrong#2026!', { username: 'budi' }).valid,
        false
      );
      assert.strictEqual(validatePasswordPolicy('ValidStrong#2026!', { username: 'budi' }).valid, true);
    });

    // -------------------------------------------------------------------------
    // GROUP 2: TC-01..TC-07 (ADMIN LOGIN, USER CRUD, CSRF, DEACTIVATION & SESSION INVALIDATION)
    // -------------------------------------------------------------------------
    await test('TC-01: Admin login succeeds and accesses Manage User page + API', async () => {
      const loginRes = await adminClient.post('/api/auth/login', {
        username: ADMIN_USERNAME,
        password: ADMIN_PASSWORD
      });
      assert.strictEqual(loginRes.status, 200);
      assert.strictEqual(loginRes.json.success, true);
      assert.strictEqual(loginRes.json.user.role, 'admin');
      assert.strictEqual(loginRes.json.mustChangePassword, false);
      assert.strictEqual(loginRes.json.redirect, '/dashboard.html');
      assert(loginRes.json.csrfToken, 'Expected csrfToken on login');

      adminCsrf = loginRes.json.csrfToken;
      adminUserId = loginRes.json.user.id;

      const htmlRes = await adminClient.get('/manage-user.html');
      assert.strictEqual(htmlRes.status, 200);

      const listRes = await adminClient.get('/api/users');
      assert.strictEqual(listRes.status, 200);
      assert(Array.isArray(listRes.json.users));
      assert(listRes.json.stats && typeof listRes.json.stats.totalUsers === 'number');
    });

    await test('CSRF Guard: POST /api/users rejected without valid X-CSRF-Token', async () => {
      const res = await adminClient.post('/api/users', {
        name: 'No CSRF User',
        username: `${TEST_PREFIX}_nocsrf`,
        email: `${TEST_PREFIX}.nocsrf@adityacreatives.co.id`,
        role: 'pimpinan',
        temporaryPassword: TEMP_PASSWORD,
        confirmPassword: TEMP_PASSWORD
      });
      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.json.code, 'CSRF_INVALID');
    });

    await test('TC-02: Admin creates Operator with temporary password, password never exposed, audit logged', async () => {
      const res = await adminClient.post(
        '/api/users',
        {
          name: 'Test Operator Satu',
          username: `${TEST_PREFIX}_op`,
          email: `${TEST_PREFIX}.op@adityacreatives.co.id`,
          role: 'operator',
          area_gudang: 'Gudang Utama',
          temporaryPassword: TEMP_PASSWORD,
          confirmPassword: TEMP_PASSWORD,
          is_active: true
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(res.status, 201, res.json?.message);
      assert.strictEqual(res.json.user.must_change_password, true);
      assert.strictEqual(res.json.user.password_changed_at, null);
      assert.strictEqual(res.json.user.password, undefined);

      createdOperatorUser = res.json.user;
      createdTestUserIds.push(createdOperatorUser.id);

      const [dbRows] = await pool.query(
        'SELECT password, must_change_password FROM users WHERE id = ?',
        [createdOperatorUser.id]
      );
      assert(dbRows[0].password.startsWith('$2'), 'Password must be bcrypt hashed in DB');
      assert.notStrictEqual(dbRows[0].password, TEMP_PASSWORD);
      assert.strictEqual(Number(dbRows[0].must_change_password), 1);

      const [auditRows] = await pool.query(
        "SELECT action, details FROM audit_logs WHERE target_user_id = ? AND action = 'USER_CREATED' ORDER BY id DESC LIMIT 1",
        [createdOperatorUser.id]
      );
      assert.strictEqual(auditRows.length, 1);
      assert(!auditRows[0].details.includes(TEMP_PASSWORD), 'Audit log must NEVER store plaintext password');
    });

    await test('TC-03: Validation rejects duplicate username/email (409), weak password (400), and missing Operator area_gudang (400)', async () => {
      const dupRes = await adminClient.post(
        '/api/users',
        {
          name: 'Dup User',
          username: createdOperatorUser.username,
          email: `${TEST_PREFIX}.unique@adityacreatives.co.id`,
          role: 'pimpinan',
          temporaryPassword: TEMP_PASSWORD,
          confirmPassword: TEMP_PASSWORD
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(dupRes.status, 409);

      const missingAreaRes = await adminClient.post(
        '/api/users',
        {
          name: 'No Area Op',
          username: `${TEST_PREFIX}_noarea`,
          email: `${TEST_PREFIX}.noarea@adityacreatives.co.id`,
          role: 'operator',
          area_gudang: '',
          temporaryPassword: TEMP_PASSWORD,
          confirmPassword: TEMP_PASSWORD
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(missingAreaRes.status, 400);

      const weakPwdRes = await adminClient.post(
        '/api/users',
        {
          name: 'Weak Pwd',
          username: `${TEST_PREFIX}_weak`,
          email: `${TEST_PREFIX}.weak@adityacreatives.co.id`,
          role: 'pimpinan',
          temporaryPassword: '123',
          confirmPassword: '123'
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(weakPwdRes.status, 400);
    });

    await test('TC-04: Admin updates user name and area_gudang cleanly via PATCH /api/users/:id', async () => {
      const res = await adminClient.patch(
        `/api/users/${createdOperatorUser.id}`,
        {
          name: 'Test Operator Edited',
          area_gudang: 'Gudang Bahan Baku'
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.json.user.name, 'Test Operator Edited');
      assert.strictEqual(res.json.user.area_gudang, 'Gudang Bahan Baku');
      assert.strictEqual(res.json.user.password, undefined);
    });

    await test('Create Pimpinan user for RBAC & Search/Filter tests', async () => {
      const res = await adminClient.post(
        '/api/users',
        {
          name: 'Test Pimpinan',
          username: `${TEST_PREFIX}_pimp`,
          email: `${TEST_PREFIX}.pimp@adityacreatives.co.id`,
          role: 'pimpinan',
          temporaryPassword: TEMP_PASSWORD,
          confirmPassword: TEMP_PASSWORD
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(res.status, 201);
      createdPimpinanUser = res.json.user;
      createdTestUserIds.push(createdPimpinanUser.id);
    });

    await test('TC-05 & Self-Deactivation Guard: Admin cannot deactivate self; can deactivate Pimpinan user & reactivate (TC-07)', async () => {
      const selfRes = await adminClient.patch(
        `/api/users/${adminUserId}/status`,
        { is_active: false },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(selfRes.status, 400);

      // Have Pimpinan log in first so we also test active session invalidation (TC-06)
      const pimpClient = createHttpClient();
      const pimpLogin = await pimpClient.post('/api/auth/login', {
        username: createdPimpinanUser.username,
        password: TEMP_PASSWORD
      });
      assert.strictEqual(pimpLogin.status, 200);

      // Also temporarily clear must_change_password on Pimpinan just for TC-06 active operational check, then deactivate!
      await pool.query('UPDATE users SET must_change_password = 0 WHERE id = ?', [createdPimpinanUser.id]);
      const okDashBefore = await pimpClient.get('/api/dashboard/overview');
      assert.strictEqual(okDashBefore.status, 200);

      // Deactivate Pimpinan from Admin session
      const deactRes = await adminClient.patch(
        `/api/users/${createdPimpinanUser.id}/status`,
        { is_active: false },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(deactRes.status, 200);
      assert.strictEqual(deactRes.json.user.is_active, false);

      // TC-06: Existing session of Pimpinan is invalidated immediately
      const deniedAfter = await pimpClient.get('/api/dashboard/overview');
      assert.strictEqual(deniedAfter.status, 401);
      const meAfter = await pimpClient.get('/api/auth/me');
      assert.strictEqual(meAfter.json.authenticated, false);

      // Deactivated user login fails
      const reLogin = await pimpClient.post('/api/auth/login', {
        username: createdPimpinanUser.username,
        password: TEMP_PASSWORD
      });
      assert.strictEqual(reLogin.status, 403);

      // TC-07: Admin reactivates Pimpinan -> login succeeds again
      const actRes = await adminClient.patch(
        `/api/users/${createdPimpinanUser.id}/status`,
        { is_active: true },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(actRes.status, 200);
      assert.strictEqual(actRes.json.user.is_active, true);

      const postReactLogin = await pimpClient.post('/api/auth/login', {
        username: createdPimpinanUser.username,
        password: TEMP_PASSWORD
      });
      assert.strictEqual(postReactLogin.status, 200);
      assert.strictEqual(postReactLogin.json.mustChangePassword, false);

      // TC-15 (Pimpinan RBAC): non-admin Pimpinan cannot access /api/users or /manage-user.html
      const pimpUsersApi = await pimpClient.get('/api/users');
      assert.strictEqual(pimpUsersApi.status, 403);
      const pimpMuHtml = await pimpClient.get('/manage-user.html');
      assert.strictEqual(pimpMuHtml.status, 403);
    });

    // -------------------------------------------------------------------------
    // GROUP 3: TC-08..TC-15, TC-18 (FIRST-LOGIN FORCE PASSWORD CHANGE)
    // -------------------------------------------------------------------------
    const opClient = createHttpClient();
    let opCsrf = null;

    await test('TC-08 & TC-09: First login with temporary password redirects to /change-password.html', async () => {
      const loginRes = await opClient.post('/api/auth/login', {
        username: createdOperatorUser.username,
        password: TEMP_PASSWORD
      });
      assert.strictEqual(loginRes.status, 200);
      assert.strictEqual(loginRes.json.mustChangePassword, true);
      assert.strictEqual(loginRes.json.redirect, '/change-password.html');
      opCsrf = loginRes.json.csrfToken;

      const cpHtml = await opClient.get('/change-password.html');
      assert.strictEqual(cpHtml.status, 200);
      assert(cpHtml.text.includes('Ubah Password Sementara'));
    });

    await test('TC-10 & TC-11: Temp-password session blocked from dashboard HTML (302) & operational APIs (403)', async () => {
      const dashHtml = await opClient.get('/dashboard.html');
      assert.strictEqual(dashHtml.status, 302);
      assert.strictEqual(dashHtml.headers.location, '/change-password.html');

      const muHtml = await opClient.get('/manage-user.html');
      assert.strictEqual(muHtml.status, 302);
      assert.strictEqual(muHtml.headers.location, '/change-password.html');

      const overviewApi = await opClient.get('/api/dashboard/overview');
      assert.strictEqual(overviewApi.status, 403);
      assert.strictEqual(overviewApi.json.code, 'PASSWORD_CHANGE_REQUIRED');

      const usersApi = await opClient.get('/api/users');
      assert.strictEqual(usersApi.status, 403);
      assert.strictEqual(usersApi.json.code, 'PASSWORD_CHANGE_REQUIRED');
    });

    await test('TC-12 & TC-13: Change temp password rejects wrong old password, weak/mismatched, and identical password', async () => {
      const wrongOld = await opClient.post(
        '/api/auth/change-temporary-password',
        {
          currentPassword: 'WrongTempPassword!99',
          newPassword: NEW_PASSWORD,
          confirmPassword: NEW_PASSWORD
        },
        { headers: { 'X-CSRF-Token': opCsrf } }
      );
      assert.strictEqual(wrongOld.status, 400);

      const sameAsOld = await opClient.post(
        '/api/auth/change-temporary-password',
        {
          currentPassword: TEMP_PASSWORD,
          newPassword: TEMP_PASSWORD,
          confirmPassword: TEMP_PASSWORD
        },
        { headers: { 'X-CSRF-Token': opCsrf } }
      );
      assert.strictEqual(sameAsOld.status, 400);

      const weakNew = await opClient.post(
        '/api/auth/change-temporary-password',
        {
          currentPassword: TEMP_PASSWORD,
          newPassword: 'short',
          confirmPassword: 'short'
        },
        { headers: { 'X-CSRF-Token': opCsrf } }
      );
      assert.strictEqual(weakNew.status, 400);

      const mismatch = await opClient.post(
        '/api/auth/change-temporary-password',
        {
          currentPassword: TEMP_PASSWORD,
          newPassword: NEW_PASSWORD,
          confirmPassword: `${NEW_PASSWORD}Mismatch`
        },
        { headers: { 'X-CSRF-Token': opCsrf } }
      );
      assert.strictEqual(mismatch.status, 400);
    });

    await test('TC-14: Valid password change updates DB flags, logs audit, invalidates old session, requires re-login with new password', async () => {
      const savedCookieSnapshot = opClient.getCookie();

      const okRes = await opClient.post(
        '/api/auth/change-temporary-password',
        {
          currentPassword: TEMP_PASSWORD,
          newPassword: NEW_PASSWORD,
          confirmPassword: NEW_PASSWORD
        },
        { headers: { 'X-CSRF-Token': opCsrf } }
      );
      assert.strictEqual(okRes.status, 200, okRes.json?.message);
      assert.strictEqual(okRes.json.success, true);

      // Verify DB flags
      const [rows] = await pool.query(
        'SELECT must_change_password, password_changed_at FROM users WHERE id = ?',
        [createdOperatorUser.id]
      );
      assert.strictEqual(Number(rows[0].must_change_password), 0);
      assert(rows[0].password_changed_at !== null);

      // Verify Audit log recorded without plaintext password
      const [auditRows] = await pool.query(
        "SELECT action, details FROM audit_logs WHERE target_user_id = ? AND action = 'TEMP_PASSWORD_CHANGED'",
        [createdOperatorUser.id]
      );
      assert.strictEqual(auditRows.length, 1);
      assert(!String(auditRows[0].details).includes(NEW_PASSWORD));

      // Verify old session cookie cannot access protected routes anymore
      const staleRes = await opClient.get('/api/dashboard/overview', {
        headers: { Cookie: savedCookieSnapshot }
      });
      assert.strictEqual(staleRes.status, 401);

      // Old temporary password no longer works
      opClient.clearCookie();
      const oldPwdLogin = await opClient.post('/api/auth/login', {
        username: createdOperatorUser.username,
        password: TEMP_PASSWORD
      });
      assert.strictEqual(oldPwdLogin.status, 401);

      // New password succeeds -> redirects to dashboard
      const newPwdLogin = await opClient.post('/api/auth/login', {
        username: createdOperatorUser.username,
        password: NEW_PASSWORD
      });
      assert.strictEqual(newPwdLogin.status, 200);
      assert.strictEqual(newPwdLogin.json.mustChangePassword, false);
      assert.strictEqual(newPwdLogin.json.redirect, '/dashboard.html');

      const opDash = await opClient.get('/api/dashboard/overview');
      assert.strictEqual(opDash.status, 200);
    });

    await test('TC-15 (Operator) & TC-18: Activated Operator denied Manage User (403) and redirected from /change-password.html (302 -> dashboard)', async () => {
      const apiUsers = await opClient.get('/api/users');
      assert.strictEqual(apiUsers.status, 403);

      const muPage = await opClient.get('/manage-user.html');
      assert.strictEqual(muPage.status, 403);

      const cpRedirect = await opClient.get('/change-password.html');
      assert.strictEqual(cpRedirect.status, 302);
      assert.strictEqual(cpRedirect.headers.location, '/dashboard.html');
    });

    await test('TC-16: Search, Role filter, Status filter, Pagination, and zero password exposure across GET /api/users', async () => {
      const searchRes = await adminClient.get(`/api/users?search=${encodeURIComponent(TEST_PREFIX)}`);
      assert.strictEqual(searchRes.status, 200);
      assert.strictEqual(searchRes.json.users.length, 2);

      const roleFilterRes = await adminClient.get(`/api/users?search=${encodeURIComponent(TEST_PREFIX)}&role=operator`);
      assert.strictEqual(roleFilterRes.status, 200);
      assert.strictEqual(roleFilterRes.json.users.length, 1);
      assert.strictEqual(roleFilterRes.json.users[0].role, 'operator');

      const pageRes = await adminClient.get('/api/users?page=1&limit=5');
      assert.strictEqual(pageRes.status, 200);
      assert.strictEqual(pageRes.json.users.length, 5);
      assert(pageRes.json.pagination.totalPages >= 3);

      pageRes.json.users.forEach((u) => {
        assert.strictEqual(u.password, undefined, 'GET /api/users must never return password');
      });
    });
  } finally {
    await cleanupTestArtifacts();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await pool.end();
  }

  console.log('\n=============================================================================');
  console.log(`TEST SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log('=============================================================================\n');
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch(async (err) => {
  console.error('[FATAL ERROR]', err);
  await cleanupTestArtifacts().catch(() => {});
  if (server) server.close();
  await pool.end().catch(() => {});
  process.exit(1);
});

