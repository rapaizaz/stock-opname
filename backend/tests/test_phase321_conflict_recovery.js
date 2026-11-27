/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - PHASE 3.2.1 HOTFIX VERIFICATION SUITE
 * Tests Stock Version Conflict, Multi-Item Conflict Detection, Conflict
 * Reconciliation Recovery, Concurrent Approval Protection, and Toast/Modal Guard.
 * Uses isolated test warehouse & items (never mutates FG-118 or seeded stock).
 * =============================================================================
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { pool } = require('../config/database');
const app = require('../server');

const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || 'AdityaAdmin#2026!';
const TEMP_PASSWORD = 'TempHotfix321@2026!';
const USER_PASSWORD = 'UserHotfix321@2026!';
const SUFFIX = String(Date.now()).slice(-6);

let server;
let baseUrl;
const createdUserIds = [];
const createdSessionIds = [];
let testWhId = null;
let testAreaId = null;
const testItemIds = [];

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
  const session = await loginAs(username, USER_PASSWORD);
  return { id: uid, name, session };
}

async function runTests() {
  let passed = 0;
  let failed = 0;
  const pass = (m) => { console.log(`  [PASS] ${m}`); passed++; };
  const fail = (m, e) => { console.error(`  [FAIL] ${m}: ${e.message || e}`); failed++; };

  console.log('\n=============================================================================');
  console.log('PT ADITYA CREATIVES MANUFACTURING - PHASE 3.2.1 CONFLICT & RECOVERY SUITE');
  console.log('=============================================================================\n');

  try {
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const adminSession = await loginAs('acm.admin', ADMIN_PASSWORD);

    // Create isolated test warehouse, area, and 2 test items with balances
    const whName = `Gudang Iso ${SUFFIX}`;
    const [whIns] = await pool.query(
      'INSERT INTO warehouses (code, name, location, is_active, created_by) VALUES (?, ?, ?, 1, ?)',
      [`ISO-${SUFFIX}`, whName, 'Test Zone', adminSession.user.id]
    );
    testWhId = whIns.insertId;

    const [areaIns] = await pool.query(
      'INSERT INTO warehouse_areas (warehouse_id, code, name, is_active) VALUES (?, ?, ?, 1)',
      [testWhId, `R-${SUFFIX}`, 'Rak Iso 1']
    );
    testAreaId = areaIns.insertId;

    const [[unitRow]] = await pool.query('SELECT id FROM units LIMIT 1');
    const [[catRow]] = await pool.query('SELECT id FROM categories LIMIT 1');

    for (let k = 1; k <= 2; k++) {
      const [itIns] = await pool.query(
        'INSERT INTO items (item_code, name, category_id, unit_id, classification, is_active) VALUES (?, ?, ?, ?, ?, 1)',
        [`ISO-IT-${k}-${SUFFIX}`, `Isolated Item ${k}`, catRow.id, unitRow.id, 'FG']
      );
      testItemIds.push(itIns.insertId);
      await pool.query(
        'INSERT INTO inventory_balances (item_id, warehouse_area_id, quantity, version) VALUES (?, ?, ?, 1)',
        [itIns.insertId, testAreaId, 50]
      );
    }

    const op = await createActivatedUser(adminSession, {
      name: `Op Iso ${SUFFIX}`,
      username: `op.iso.${SUFFIX}`,
      role: 'operator',
      area_gudang: whName
    });
    const pimp = await createActivatedUser(adminSession, {
      name: `Pimp Iso ${SUFFIX}`,
      username: `pimp.iso.${SUFFIX}`,
      role: 'pimpinan'
    });

    // 1. Draft save + Submit without mutating inventory_balances, then Normal Approval + Concurrent Approval protection
    try {
      const c1 = await makeRequest(
        'POST', '/api/opname/sessions',
        { title: `Normal & Concurrent ${SUFFIX}`, warehouse_id: testWhId, pic_operator_id: op.id, opname_date: '2026-11-26' },
        { Cookie: op.session.cookie, 'x-csrf-token': op.session.csrfToken }
      );
      assert.strictEqual(c1.statusCode, 201);
      const s1 = c1.data.session.id;
      createdSessionIds.push(s1);

      await makeRequest(
        'POST', `/api/opname/sessions/${s1}/items`,
        { items: [{ item_id: testItemIds[0], warehouse_area_id: testAreaId, physical_qty: 55 }] },
        { Cookie: op.session.cookie, 'x-csrf-token': op.session.csrfToken }
      );
      const [[balBeforeSub]] = await pool.query('SELECT quantity, version FROM inventory_balances WHERE item_id = ? AND warehouse_area_id = ?', [testItemIds[0], testAreaId]);
      assert.strictEqual(Number(balBeforeSub.quantity), 50);
      assert.strictEqual(Number(balBeforeSub.version), 1);

      await makeRequest('POST', `/api/opname/sessions/${s1}/submit`, {}, { Cookie: op.session.cookie, 'x-csrf-token': op.session.csrfToken });
      const [[balAfterSub]] = await pool.query('SELECT quantity, version FROM inventory_balances WHERE item_id = ? AND warehouse_area_id = ?', [testItemIds[0], testAreaId]);
      assert.strictEqual(Number(balAfterSub.quantity), 50);
      assert.strictEqual(Number(balAfterSub.version), 1);

      // Unauthorized approval by Admin & Operator -> 403
      const admApp = await makeRequest('POST', `/api/opname/sessions/${s1}/approve`, {}, { Cookie: adminSession.cookie, 'x-csrf-token': adminSession.csrfToken });
      assert.strictEqual(admApp.statusCode, 403);
      const opApp = await makeRequest('POST', `/api/opname/sessions/${s1}/approve`, {}, { Cookie: op.session.cookie, 'x-csrf-token': op.session.csrfToken });
      assert.strictEqual(opApp.statusCode, 403);

      // Concurrent approval requests (2 simultaneous) -> exactly 1 succeeds (200), 1 rejected (409)
      const [rA, rB] = await Promise.all([
        makeRequest('POST', `/api/opname/sessions/${s1}/approve`, { notes: 'Concurrent A' }, { Cookie: pimp.session.cookie, 'x-csrf-token': pimp.session.csrfToken }),
        makeRequest('POST', `/api/opname/sessions/${s1}/approve`, { notes: 'Concurrent B' }, { Cookie: pimp.session.cookie, 'x-csrf-token': pimp.session.csrfToken })
      ]);
      const statuses = [rA.statusCode, rB.statusCode].sort();
      assert.deepStrictEqual(statuses, [200, 409], `Expected [200, 409] for concurrent approve, got ${statuses}`);

      const [[balAfterApp]] = await pool.query('SELECT quantity, version FROM inventory_balances WHERE item_id = ? AND warehouse_area_id = ?', [testItemIds[0], testAreaId]);
      assert.strictEqual(Number(balAfterApp.quantity), 55);
      assert.strictEqual(Number(balAfterApp.version), 2);
      pass('Draft/Submit isolation, RBAC (403), Normal Approval, and Concurrent Approval ([200, 409]) verified');
    } catch (e) {
      fail('Normal & concurrent approval', e);
      throw e;
    }

    // 2. Multi-Item Conflict Detection, Complete Rollback, Reject -> Reconcile -> Resubmit -> Approve
    try {
      const c2 = await makeRequest(
        'POST', '/api/opname/sessions',
        { title: `Conflict Recovery ${SUFFIX}`, warehouse_id: testWhId, pic_operator_id: op.id, opname_date: '2026-11-26' },
        { Cookie: op.session.cookie, 'x-csrf-token': op.session.csrfToken }
      );
      const s2 = c2.data.session.id;
      createdSessionIds.push(s2);

      // Count BOTH items (item 0 has version 2, item 1 has version 1)
      await makeRequest(
        'POST', `/api/opname/sessions/${s2}/items`,
        {
          items: [
            { item_id: testItemIds[0], warehouse_area_id: testAreaId, physical_qty: 60 },
            { item_id: testItemIds[1], warehouse_area_id: testAreaId, physical_qty: 45 }
          ]
        },
        { Cookie: op.session.cookie, 'x-csrf-token': op.session.csrfToken }
      );
      await makeRequest('POST', `/api/opname/sessions/${s2}/submit`, {}, { Cookie: op.session.cookie, 'x-csrf-token': op.session.csrfToken });

      // Simulate legitimate stock change on BOTH items after snapshot
      await pool.query('UPDATE inventory_balances SET quantity = 58, version = version + 1 WHERE item_id = ? AND warehouse_area_id = ?', [testItemIds[0], testAreaId]);
      await pool.query('UPDATE inventory_balances SET quantity = 48, version = version + 1 WHERE item_id = ? AND warehouse_area_id = ?', [testItemIds[1], testAreaId]);

      // Approve must return 409 STALE_STOCK_CONFLICT with BOTH conflicting items
      const confRes = await makeRequest(
        'POST', `/api/opname/sessions/${s2}/approve`, { notes: 'Should detect 2 conflicts' },
        { Cookie: pimp.session.cookie, 'x-csrf-token': pimp.session.csrfToken }
      );
      assert.strictEqual(confRes.statusCode, 409);
      assert.strictEqual(confRes.data.code, 'STALE_STOCK_CONFLICT');
      assert.strictEqual(confRes.data.errors.length, 2, `Expected 2 conflicts in errors[], got ${confRes.data.errors && confRes.data.errors.length}`);

      // Verify zero partial updates & conflict audit log preserved
      const [[b0]] = await pool.query('SELECT quantity, version FROM inventory_balances WHERE item_id = ? AND warehouse_area_id = ?', [testItemIds[0], testAreaId]);
      assert.strictEqual(Number(b0.quantity), 58);
      assert.strictEqual(Number(b0.version), 3);

      const [confLogs] = await pool.query("SELECT * FROM audit_logs WHERE entity_type = 'stock_opname_sessions' AND entity_id = ? AND action = 'OPNAME_APPROVAL_CONFLICT'", [s2]);
      assert.ok(confLogs.length > 0);

      // Pimpinan rejects for revision
      const rejRes = await makeRequest(
        'POST', `/api/opname/sessions/${s2}/reject`, { reason: 'Terdapat konflik stok, silakan sinkronkan dan hitung ulang.' },
        { Cookie: pimp.session.cookie, 'x-csrf-token': pimp.session.csrfToken }
      );
      assert.strictEqual(rejRes.statusCode, 200);

      // Operator reconciles snapshot explicitly
      const recRes = await makeRequest(
        'POST', `/api/opname/sessions/${s2}/reconcile`,
        { items: [{ item_id: testItemIds[0], warehouse_area_id: testAreaId }, { item_id: testItemIds[1], warehouse_area_id: testAreaId }] },
        { Cookie: op.session.cookie, 'x-csrf-token': op.session.csrfToken }
      );
      assert.strictEqual(recRes.statusCode, 200);
      assert.strictEqual(recRes.data.reconciled_items.length, 2);
      assert.strictEqual(recRes.data.session.status, 'in_progress');

      // Audit log OPNAME_CONFLICT_RECONCILED must exist
      const [recLogs] = await pool.query("SELECT * FROM audit_logs WHERE entity_type = 'stock_opname_sessions' AND entity_id = ? AND action = 'OPNAME_CONFLICT_RECONCILED'", [s2]);
      assert.ok(recLogs.length > 0);

      // Operator recounts & resubmits, Pimpinan approves cleanly!
      await makeRequest(
        'POST', `/api/opname/sessions/${s2}/items`,
        { items: [{ item_id: testItemIds[0], warehouse_area_id: testAreaId, physical_qty: 59 }] },
        { Cookie: op.session.cookie, 'x-csrf-token': op.session.csrfToken }
      );
      await makeRequest('POST', `/api/opname/sessions/${s2}/submit`, {}, { Cookie: op.session.cookie, 'x-csrf-token': op.session.csrfToken });
      const finalApp = await makeRequest('POST', `/api/opname/sessions/${s2}/approve`, { notes: 'Disetujui pasca rekonsiliasi' }, { Cookie: pimp.session.cookie, 'x-csrf-token': pimp.session.csrfToken });
      assert.strictEqual(finalApp.statusCode, 200);
      assert.strictEqual(finalApp.data.session.status, 'approved');

      const [[b0Final]] = await pool.query('SELECT quantity, version FROM inventory_balances WHERE item_id = ? AND warehouse_area_id = ?', [testItemIds[0], testAreaId]);
      assert.strictEqual(Number(b0Final.quantity), 59);
      assert.strictEqual(Number(b0Final.version), 4);

      pass('Multi-item 409 conflict rollback, OPNAME_APPROVAL_CONFLICT audit, Reject -> Reconcile -> Resubmit -> Approve verified');
    } catch (e) {
      fail('Multi-item conflict & recovery', e);
    }

    // 3. Frontend duplicate notification & modal-close guards
    try {
      const persJs = fs.readFileSync(path.join(__dirname, '../../persetujuan.js'), 'utf8');
      const detJs = fs.readFileSync(path.join(__dirname, '../../detail-opname.js'), 'utf8');
      assert.ok(persJs.includes('isSubmittingApprove'), 'persetujuan.js must guard against rapid repeated approve clicks');
      assert.ok(persJs.includes('listenersAttached'), 'persetujuan.js must prevent duplicate event listeners');
      assert.ok(persJs.includes('dataset.toastMsg'), 'persetujuan.js showToast must deduplicate identical toasts');
      assert.ok(detJs.includes('btnReconcileOpname'), 'detail-opname.js must expose conflict reconciliation button');
      pass('Frontend duplicate-click, listener, toast deduplication & reconcile UI guards verified');
    } catch (e) {
      fail('Frontend duplicate notification guards', e);
    }
  } finally {
    for (const sid of createdSessionIds) {
      await pool.query('DELETE FROM inventory_movements WHERE reference_type = "stock_opname_sessions" AND reference_id = ?', [sid]).catch(() => {});
      await pool.query('DELETE FROM stock_opname_approvals WHERE session_id = ?', [sid]).catch(() => {});
      await pool.query('DELETE FROM stock_opname_items WHERE session_id = ?', [sid]).catch(() => {});
      await pool.query('DELETE FROM stock_opname_session_areas WHERE session_id = ?', [sid]).catch(() => {});
      await pool.query('DELETE FROM stock_opname_session_members WHERE session_id = ?', [sid]).catch(() => {});
      await pool.query('DELETE FROM audit_logs WHERE entity_type = "stock_opname_sessions" AND entity_id = ?', [sid]).catch(() => {});
      await pool.query('DELETE FROM stock_opname_sessions WHERE id = ?', [sid]).catch(() => {});
    }
    for (const iid of testItemIds) {
      await pool.query('DELETE FROM inventory_movements WHERE item_id = ?', [iid]).catch(() => {});
      await pool.query('DELETE FROM inventory_balances WHERE item_id = ?', [iid]).catch(() => {});
      await pool.query('DELETE FROM items WHERE id = ?', [iid]).catch(() => {});
    }
    if (testAreaId) await pool.query('DELETE FROM warehouse_areas WHERE id = ?', [testAreaId]).catch(() => {});
    if (testWhId) await pool.query('DELETE FROM warehouses WHERE id = ?', [testWhId]).catch(() => {});
    for (const uid of createdUserIds) {
      await pool.query('DELETE FROM audit_logs WHERE actor_id = ?', [uid]).catch(() => {});
      await pool.query('DELETE FROM users WHERE id = ?', [uid]).catch(() => {});
    }
    if (server) server.close();
  }

  console.log('\n=============================================================================');
  console.log(`PHASE 3.2.1 SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log('=============================================================================');
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
